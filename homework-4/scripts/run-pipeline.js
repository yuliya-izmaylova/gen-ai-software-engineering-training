#!/usr/bin/env node
'use strict';
/**
 * 4-agent bug pipeline runner.
 *
 *   researcher -> verifier (owns research repairs via handoff) -> planner -> fixer
 *   -> review cycle: [security || tests] -> gates -> final tests
 *        any src change (security remediation or test repair) sends the cycle round again
 *   -> regression check (new tests must fail on the old code by assertion) -> summary
 *
 * Usage: npm run pipeline -- [--bug 001] [--root <project>] [--demo-flawed-research]
 *          [--no-regression-check] [--regression-only] [--budget <usd per agent>] [--total-budget <usd>] [--dry-run]
 * Exit codes: 0 all gates passed | 1 a stage failed | 2 a quality gate failed | 130 interrupted
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

// ---------- configuration ----------
const { HOME, loadConfig } = require('./config');
const { runTests, sandboxed, resolveMode } = require('./safe-test');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };

const ROOT = path.resolve(opt('root', HOME));             // project the agents work on
const cfg = loadConfig(ROOT);
const SANDBOX = resolveMode(cfg.testSandbox);
// The only shell command agents may run: the sandboxed test runner (whole suite, or one file as an argument).
const q = (p) => (/\s/.test(p) ? `"${p}"` : p);
const SAFE_TEST = ROOT === HOME ? 'node scripts/safe-test.js' : `node ${q(path.join(HOME, 'scripts/safe-test.js'))} --root ${q(ROOT)}`;
if (flag('no-regression-check')) cfg.regressionCheck = false;
if (opt('total-budget')) cfg.maxTotalUsd = Number(opt('total-budget'));

const BUG_ID = opt('bug', '001');
if (!/^[\w.-]+$/.test(BUG_ID) || BUG_ID.includes('..')) { console.error(`Invalid --bug id: ${BUG_ID}`); process.exit(1); }
const BUG = `${cfg.bugsDir}/${BUG_ID}`;
const RUN = path.join(ROOT, '.pipeline');
const BUDGET = opt('budget', '');
const results = [];                                       // one row per agent run, for the summary

class GateError extends Error {}                          // a quality gate failed (exit 2)
const sh = (cmd, cwd = ROOT) => spawnSync(cmd, { cwd, shell: true, encoding: 'utf8' });
const git = (args, cwd = ROOT) => spawnSync('git', args, { cwd, encoding: 'utf8' });
const read = (rel) => fs.existsSync(path.join(ROOT, rel)) ? fs.readFileSync(path.join(ROOT, rel), 'utf8') : '';
const need = (rel) => { if (!read(rel)) throw new Error(`Expected output missing or empty: ${rel}`); };
const fill = (s) => s.replaceAll('<BUG>', BUG).replaceAll('<TEST_CMD>', SAFE_TEST)
  .replaceAll('<SRC>', cfg.srcDirs.join(', ')).replaceAll('<TESTS>', cfg.testDirs.join(', '));
const tail = (r, n) => (r.stdout + r.stderr).slice(-n);

// ---------- status schemas (sent to the CLI as --json-schema, re-validated here) ----------
const SCHEMAS = JSON.parse(fs.readFileSync(path.join(HOME, 'schemas/status-schemas.json'), 'utf8'));
// Minimal JSON-Schema subset validator (type, enum, required, properties, items, minimum): zero dependencies.
function validate(v, sch, at = '$') {
  if (sch.enum && !sch.enum.includes(v)) return [`${at}: ${JSON.stringify(v)} not in [${sch.enum.join('|')}]`];
  const t = sch.type; const errs = [];
  if (t === 'integer' && !Number.isInteger(v)) return [`${at}: expected integer`];
  if (t === 'boolean' && typeof v !== 'boolean') return [`${at}: expected boolean`];
  if (t === 'string' && typeof v !== 'string') return [`${at}: expected string`];
  if (sch.minimum !== undefined && v < sch.minimum) errs.push(`${at}: below minimum ${sch.minimum}`);
  if (t === 'array') {
    if (!Array.isArray(v)) return [`${at}: expected array`];
    v.forEach((x, i) => errs.push(...validate(x, sch.items || {}, `${at}[${i}]`)));
  }
  if (t === 'object') {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return [`${at}: expected object`];
    for (const k of sch.required || []) if (!(k in v)) errs.push(`${at}.${k}: required`);
    for (const [k, sub] of Object.entries(sch.properties || {})) if (k in v) errs.push(...validate(v[k], sub, `${at}.${k}`));
  }
  return errs;
}

// ---------- agents: parse *.agent.md, load skills, derive permissions ----------
function parseAgent(file) {
  const m = fs.readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`No frontmatter: ${file}`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':'); let v = line.slice(i + 1).trim();
    if (v.startsWith('[')) v = v.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean);
    meta[line.slice(0, i).trim()] = v;
  }
  for (const k of ['name', 'model', 'tools', 'skills', 'handoffs', 'writes']) if (meta[k] === undefined) throw new Error(`${file}: missing "${k}"`);
  if (!SCHEMAS[meta.name]) throw new Error(`${file}: no status schema for "${meta.name}" in schemas/status-schemas.json`);
  const skills = meta.skills.map((s) => `\n\n---\n## Skill: ${s}\n${fs.readFileSync(path.join(HOME, s), 'utf8')}`);
  const calls = meta.handoffs.length ? `\n\n## Handoffs allowed\nYou may call: ${meta.handoffs.join(', ')} (Agent tool).` : '\n\n## Handoffs\nYou may not call other agents.';
  const schema = `\n\n---\n## Your status schema (your final structured answer)\n\`\`\`json\n${JSON.stringify(SCHEMAS[meta.name])}\n\`\`\``;
  return { meta, prompt: fill(m[2].trim() + calls + skills.join('') + schema) };
}
const agents = {};
for (const f of fs.readdirSync(path.join(HOME, 'agents')).filter((f) => f.endsWith('.agent.md'))) {
  const { meta, prompt } = parseAgent(path.join(HOME, 'agents', f));
  agents[meta.name] = { meta, def: { description: meta.description, prompt, model: meta.model, tools: meta.tools.split(',').map((s) => s.trim()) } };
}
// A called agent writes inside the caller's session, so the session scope = own writes + handoff targets' writes.
function scopeFor(name) {
  const set = new Set();
  for (const n of [name, ...agents[name].meta.handoffs]) for (const w of agents[n].meta.writes) {
    const paths = w.includes('<SRC>') ? cfg.srcDirs.map((d) => w.replace('<SRC>', d))
      : w.includes('<TESTS>') ? cfg.testDirs.map((d) => w.replace('<TESTS>', d)) : [w];
    for (const p of paths) set.add(p.replaceAll('<BUG>', BUG));
  }
  return [...set].map((p) => `Edit(/${p})`);
}
fs.mkdirSync(path.join(RUN, 'logs'), { recursive: true });
const registry = path.join(RUN, 'agents.json');
fs.writeFileSync(registry, JSON.stringify(Object.fromEntries(Object.entries(agents).map(([k, v]) => [k, v.def])), null, 2));

// ---------- running agents ----------
// .git/hooks and .git/config are invisible to `git status` but are classic persistence vectors: fingerprint them.
const GIT_DIR = git(['rev-parse', '--absolute-git-dir']).stdout.trim();
function gitFingerprint() {
  if (!GIT_DIR) return '';
  const h = crypto.createHash('sha256');
  const hooks = path.join(GIT_DIR, 'hooks');
  if (fs.existsSync(hooks)) for (const e of fs.readdirSync(hooks).sort()) { const p = path.join(hooks, e); if (fs.statSync(p).isFile()) h.update(e + '\0' + fs.readFileSync(p)); }
  if (fs.existsSync(path.join(GIT_DIR, 'config'))) h.update(fs.readFileSync(path.join(GIT_DIR, 'config')));
  return h.digest('hex');
}
const children = new Set();
const killAll = () => { for (const c of children) c.kill('SIGTERM'); };
process.on('SIGINT', () => { killAll(); console.error('\n✘ interrupted'); process.exit(130); });
const totalCost = () => results.reduce((s, r) => s + (r.cost || 0), 0);

// Runs one agent with structured output. Resolves with the validated status object (also saved to status/<agent>.json).
function runAgent(name, task) {
  const a = agents[name]; const t0 = Date.now(); const gitBefore = gitFingerprint();
  const bash = (a.meta.bash || []).flatMap((c) => { const cc = fill(c); return [`Bash(${cc})`, `Bash(${cc}:*)`]; });
  const args = ['-p', task, '--agents', registry, '--agent', name, '--permission-mode', 'default', '--no-session-persistence',
    '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMAS[name]),
    '--allowedTools', ...scopeFor(name), ...bash,
    '--disallowedTools', 'Read(/docs/ANSWER-KEY.md)', 'Read(/.pipeline/**)', 'Edit(/.git/**)', 'Edit(/.claude/**)'];
  if (BUDGET) args.push('--max-budget-usd', BUDGET);
  console.log(`> [${name}] start  model=${a.def.model}`);
  return new Promise((resolve, reject) => {
    const p = spawn('claude', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(p);
    let out = '', err = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; p.kill('SIGTERM'); }, 25 * 60 * 1000);
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('close', (code, signal) => {
      clearTimeout(timer); children.delete(p);
      fs.appendFileSync(path.join(RUN, 'logs', `${name}.log`), `\n=== ${new Date().toISOString()} ===\n${out}\n${err}`);
      const secs = Math.round((Date.now() - t0) / 1000);
      let res = null; try { res = JSON.parse(out); } catch { /* reported below */ }
      const row = { stage: name, model: a.def.model, secs, cost: res?.total_cost_usd || 0, spawned: res?.subagent_stats?.spawned || 0, ok: false };
      results.push(row);
      const fail = (msg, Err = Error) => { console.log(`✘ [${name}] ${secs}s ${msg}`); reject(new Err(`${name}: ${msg}; see .pipeline/logs/${name}.log`)); };
      if (gitFingerprint() !== gitBefore) return fail('.git/hooks or .git/config changed during this agent run', GateError);
      if (timedOut) return fail('timed out after 25 min');
      if (signal) return fail(`killed (${signal})`);
      if (code !== 0 || !res) return fail(`exited ${code}${res ? '' : ' without a JSON result'}`);
      if (res.is_error || res.subtype !== 'success') return fail(`CLI reported ${res.subtype}`);
      const st = res.structured_output;
      if (!st) return fail('no structured status in the result', GateError);
      const errs = validate(st, SCHEMAS[name]);
      if (errs.length) return fail(`status violates its schema: ${errs.join('; ')}`, GateError);
      fs.mkdirSync(path.join(ROOT, BUG, 'status'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, BUG, 'status', `${name}.json`), JSON.stringify(st, null, 2));
      row.ok = true;
      console.log(`✔ [${name}] ${secs}s  $${row.cost.toFixed(3)}${row.spawned ? `  subagents=${row.spawned}` : ''}`);
      if (cfg.maxTotalUsd && totalCost() > cfg.maxTotalUsd) return reject(new GateError(`Total cost $${totalCost().toFixed(2)} exceeded the budget of $${cfg.maxTotalUsd}`));
      resolve({ status: st, spawned: row.spawned });
    });
  });
}
// Parallel agents: if one fails, stop the others, then wait until every process has exited.
async function runParallel(jobs) {
  let first = null;                                      // report the root cause, not the sibling we killed
  const ps = jobs.map(([n, t]) => runAgent(n, t).catch((e) => { if (!first) { first = e; killAll(); } throw e; }));
  const settled = await Promise.allSettled(ps);
  if (first) throw first;
  return settled.map((s) => s.value);
}
const task = (extra = '') => `Bug folder: ${BUG}. Project root is the current directory. Follow your agent instructions exactly. ${extra}`.trim();

// ---------- gates ----------
const RANK = { POOR: 0, FAIR: 1, GOOD: 2, EXCELLENT: 3 };
// Recompute the research level from the verifier's own claim counts (mirrors skills/research-quality-measurement.md).
function computedLevel(s) {
  const c = s.claims, acc = c.verified / c.total;
  if (c.fabricated > 0 || acc < 0.7) return 'POOR';
  if (acc < 0.9) return 'FAIR';
  return acc === 1 && s.missedDefects === 0 ? 'EXCELLENT' : 'GOOD';
}
function researchGate({ status: v, spawned }) {
  const c = v.claims;
  if (c.verified + c.drift + c.mismatch + c.fabricated !== c.total) throw new GateError('verifier claim counts do not add up to claims.total');
  const comp = computedLevel(v);
  if (RANK[v.quality] > RANK[comp]) throw new GateError(`verifier claimed ${v.quality} but its own counts allow at most ${comp}`);
  if ((v.status === 'PASS') !== ['EXCELLENT', 'GOOD'].includes(v.quality)) throw new GateError(`verifier status ${v.status} contradicts quality ${v.quality}`);
  if (v.handoffRounds > spawned) throw new GateError(`verifier claims ${v.handoffRounds} handoff(s) but the CLI started ${spawned} subagent(s)`);
  const summary = `${v.quality}; ${c.verified}/${c.total} verified, ${c.drift} drift, ${c.mismatch} mismatch, ${c.fabricated} fabricated, ${v.missedDefects} missed; handoffs to researcher: ${v.handoffRounds}`;
  if (v.status !== 'PASS') throw new GateError(`Research rejected after ${v.handoffRounds} handoff round(s): ${summary}`);
  return summary;
}
function fixerGate(f) {
  if (f.status !== 'SUCCESS' || !f.testsPassed) throw new GateError(`Fixer reported ${f.status}, testsPassed=${f.testsPassed}; see ${BUG}/fix-summary.md`);
  const stray = f.changedFiles.filter((p) => !cfg.srcDirs.some((d) => p === d || p.startsWith(d + '/')));
  if (stray.length) throw new GateError(`Fixer changed files outside ${cfg.srcDirs.join(', ')}: ${stray.join(', ')}`);
  const missing = f.changedFiles.filter((p) => !fs.existsSync(path.join(ROOT, p)));
  if (missing.length) throw new GateError(`Fixer listed files that do not exist: ${missing.join(', ')}`);
  return `fixer SUCCESS, ${f.changedFiles.length} file(s) changed`;
}
function securityGate(s) {
  const open = s.findings.filter((f) => f.status === 'OPEN');
  const n = open.filter((f) => ['CRITICAL', 'HIGH'].includes(f.severity)).length;
  if (n !== s.openCriticalHigh) throw new GateError(`security status inconsistent: openCriticalHigh=${s.openCriticalHigh} but ${n} OPEN CRITICAL/HIGH findings are listed`);
  const top = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'].find((l) => open.some((f) => f.severity === l)) || 'NONE';
  if (top !== s.highestOpenSeverity) throw new GateError(`security status inconsistent: highestOpenSeverity=${s.highestOpenSeverity} but the open findings say ${top}`);
  return { n, text: `security top open = ${top}, open critical/high = ${n}, injection attempts reported = ${s.injectionAttempts}` };
}
function testGate(t) {
  if (t.testsResult !== 'PASS') throw new GateError(`Test generator reports testsResult=${t.testsResult}; see ${BUG}/test-report.md`);
  const bad = Object.entries(t.first).filter(([, v]) => v !== 'ok').map(([k]) => k);
  if (bad.length) throw new GateError(`Generated tests violate FIRST: ${bad.join(', ')}`);
  if (t.testsAdded < 1 || !t.files.length) throw new GateError('Test generator added no tests');
  const stray = t.files.filter((p) => !cfg.testDirs.some((d) => p.startsWith(d + '/')) || !fs.existsSync(path.join(ROOT, p)));
  if (stray.length) throw new GateError(`Test generator listed invalid files: ${stray.join(', ')}`);
  return `tests: ${t.testsAdded} added, FIRST ok`;
}
// Byte-level fingerprint of the source dirs: proves the report-only stage changed nothing.
function fingerprint() {
  const h = crypto.createHash('sha256');
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(d, e.name); e.isDirectory() ? walk(p) : h.update(path.relative(ROOT, p) + '\0' + fs.readFileSync(p));
  } };
  cfg.srcDirs.forEach((d) => walk(path.join(ROOT, d)));
  return h.digest('hex');
}
// Working-tree entries (relative path -> {code, hash}). The snapshot taken at preflight lets the scope check
// ignore the user's own pre-existing changes and judge only what changed during the run.
function treeState() {
  const prefix = git(['rev-parse', '--show-prefix']).stdout.trim();   // project may live in a monorepo subfolder
  const state = new Map();
  for (const l of git(['status', '--porcelain', '-uall', '--', '.']).stdout.split('\n').filter(Boolean)) {
    const f = l.slice(3).split(' -> ').pop().replace(/^"|"$/g, '').slice(prefix.length);  // renames: "old -> new"
    const abs = path.join(ROOT, f);
    const hash = fs.existsSync(abs) && fs.statSync(abs).isFile() ? crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex') : 'missing';
    state.set(f, { code: l.slice(0, 2), hash, line: l });
  }
  return state;
}
let preexisting = new Map();
function scopeCheck() {
  const bad = [];
  for (const [f, { code, hash, line: l }] of treeState()) {
    const before = preexisting.get(f);
    if (before && before.hash === hash) continue;                     // user's own change, untouched by agents
    const inTests = cfg.testDirs.some((d) => f.startsWith(d + '/'));
    const ok = inTests || cfg.srcDirs.some((d) => f.startsWith(d + '/')) || f.startsWith(BUG + '/') || f.startsWith('.pipeline/');
    if (!ok) bad.push(`outside scope: ${l}`);
    if (inTests && code !== '??' && code.trim() !== 'A') bad.push(`existing test changed/deleted: ${l}`);
  }
  if (bad.length) throw new GateError(`Scope violations:\n  ${bad.join('\n  ')}`);
}
// Regression check: every NEW test file runs alone against the original code. It must fail there, and by an
// assertion: a file that passes proves nothing; a file that only crashes (e.g. imports a function the fix added)
// is inconclusive. Needs a green baseline, otherwise the old suite's own failures would hide everything.
function regressionCheck(base) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-base-'));
  try {
    // Run from the repo top level: from a subfolder, git archive also filters by that subfolder's path
    // inside the tree, which yields an EMPTY baseline when the project lives in a monorepo subfolder.
    const top = git(['rev-parse', '--show-toplevel']).stdout.trim();
    const prefix = git(['rev-parse', '--show-prefix']).stdout.trim().replace(/\/$/, '');
    const a = sh(`git archive "${base}${prefix ? ':' + prefix : ''}" | tar -x -C "${tmp}"`, top);
    if (a.status) throw new Error(`git archive failed: ${a.stderr}`);
    const missing = cfg.srcDirs.filter((d) => !fs.existsSync(path.join(tmp, d)));
    if (missing.length) throw new Error(`Baseline copy is incomplete (missing ${missing.join(', ')}); refusing to judge the tests against it.`);
    if (fs.existsSync(path.join(ROOT, 'node_modules'))) fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'));
    const added = git(['ls-files', '--others', '--exclude-standard', '--', ...cfg.testDirs]).stdout.split('\n').filter(Boolean);
    if (!added.length) throw new GateError('Regression check: no new test files were added.');
    const assertRe = new RegExp(cfg.assertionPattern);
    const rows = added.map((f) => {
      fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
      const r = sandboxed(cfg.testFileCommand.replace('{file}', `"${f}"`), tmp, SANDBOX === 'off' ? 'copy' : SANDBOX);
      const verdict = r.status === 0 ? 'passes on old code' : assertRe.test(r.stdout + r.stderr) ? 'detects bug' : 'crash only';
      console.log(`  ${verdict.padEnd(18)} ${f}`);
      return { f, verdict };
    });
    const useless = rows.filter((r) => r.verdict === 'passes on old code');
    if (useless.length) throw new GateError(`Regression check: ${useless.map((r) => r.f).join(', ')} pass(es) on the buggy code, so they prove nothing.`);
    if (!rows.some((r) => r.verdict === 'detects bug')) throw new GateError('Regression check: no new test fails on the old code by assertion (only crashes).');
    const crash = rows.filter((r) => r.verdict === 'crash only').length;
    return `${rows.length - crash}/${rows.length} new test file(s) fail on the old code by assertion${crash ? `, ${crash} inconclusive (crash only)` : ''}`;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- preflight ----------
function preflight() {
  if (git(['rev-parse', '--git-dir']).status) throw new Error('Target is not a git repository (needed for the baseline and the regression check).');
  if (!read(`${BUG}/bug-context.md`)) throw new Error(`Missing ${BUG}/bug-context.md (copy ${cfg.bugsDir}/_template).`);
  const dirty = git(['status', '--porcelain', '--', ...cfg.srcDirs, ...cfg.testDirs]).stdout.trim();
  if (dirty) throw new Error(`Commit or stash your changes in ${[...cfg.srcDirs, ...cfg.testDirs].join(', ')} first (the committed state is the "before" baseline):\n${dirty}`);
  const base = git(['rev-parse', 'HEAD']).stdout.trim();
  const t = runTests(ROOT, { cfg });
  console.log(`> baseline ${base.slice(0, 7)}  tests: ${t.status === 0 ? 'passing' : 'FAILING'}  (test sandbox: ${SANDBOX})`);
  if (SANDBOX !== 'os') console.warn(`> WARNING: test sandbox is "${SANDBOX}": agent-written tests are not OS-isolated. Prefer macOS or a container.`);
  if (t.status !== 0 && cfg.requireGreenBaseline) throw new Error(`The baseline test suite must pass before the run (set "requireGreenBaseline": false to override):\n${tail(t, 800)}`);
  fs.rmSync(path.join(ROOT, BUG, 'status'), { recursive: true, force: true });   // stale outputs must not satisfy the gates
  for (const f of ['research/codebase-research.md', 'research/verified-research.md', 'implementation-plan.md', 'fix-summary.md', 'security-report.md', 'test-report.md', 'handoffs.md', 'pipeline-summary.md'])
    fs.rmSync(path.join(ROOT, BUG, f), { force: true });
  preexisting = treeState();
  if (preexisting.size) console.log(`> ${preexisting.size} pre-existing change(s) outside ${[...cfg.srcDirs, ...cfg.testDirs].join(', ')} noted; the scope check judges only what changes during the run`);
  return base;
}

function writeSummary(gates, outcome) {
  const md = [`# Pipeline summary - bug ${BUG_ID}`, '', `**Result:** ${outcome}  `, `**Total cost:** $${totalCost().toFixed(3)}`, '',
    '| Stage | Model | Seconds | Cost (USD) | Subagents | Result |', '|---|---|---|---|---|---|',
    ...results.map((r) => `| ${r.stage} | ${r.model} | ${r.secs} | ${r.cost.toFixed(3)} | ${r.spawned} | ${r.ok ? 'ok' : 'FAILED'} |`), '',
    `Test sandbox: ${SANDBOX}`, '', '## Gates', ...gates.map((g) => `- ${g}`), '', '## Files changed', '```', git(['status', '--short', '--', '.']).stdout.trim(), '```', ''].join('\n');
  fs.mkdirSync(path.join(ROOT, BUG), { recursive: true });
  fs.writeFileSync(path.join(ROOT, BUG, 'pipeline-summary.md'), md);
  console.log('\n' + md);
}

// ---------- main ----------
(async () => {
  if (flag('dry-run')) {
    for (const n of Object.keys(agents)) console.log(`${n.padEnd(20)} ${agents[n].def.model.padEnd(7)} writes: ${scopeFor(n).join(' ')}`);
    return;
  }
  if (flag('regression-only')) {                          // re-check the current tests against HEAD, no agents
    try {
      const t = runTests(ROOT, { cfg });
      if (t.status !== 0) throw new GateError(`Current tests fail:\n${tail(t, 1500)}`);
      console.log(`> regression check against ${git(['rev-parse', '--short', 'HEAD']).stdout.trim()} (test sandbox: ${SANDBOX})`);
      console.log(`✔ regression check: ${regressionCheck(git(['rev-parse', 'HEAD']).stdout.trim())}`);
    } catch (e) { console.error(`✘ ${e.message}`); process.exit(e instanceof GateError ? 2 : 1); }
    return;
  }
  const gates = [];
  try {
    const base = preflight();

    // 1+2. research and verification. The verifier owns the repair loop (handoff to the researcher).
    if (flag('demo-flawed-research')) {
      fs.mkdirSync(path.join(ROOT, BUG, 'research'), { recursive: true });
      fs.copyFileSync(path.join(HOME, 'fixtures/flawed-codebase-research.md'), path.join(ROOT, BUG, 'research/codebase-research.md'));
      console.log('> demo: starting from the intentionally flawed research fixture');
    } else await runAgent('bug-researcher', task());
    need(`${BUG}/research/codebase-research.md`);
    const verified = await runAgent('research-verifier', task());
    need(`${BUG}/research/verified-research.md`);
    gates.push(`research: ${researchGate(verified)}`);

    // 3. plan, 4. fix
    const plan = await runAgent('bug-planner', task());
    need(`${BUG}/implementation-plan.md`);
    if (plan.status.status !== 'DONE' || plan.status.steps < 1) throw new GateError(`Planner status ${plan.status.status}, ${plan.status.steps} steps`);
    const fix = await runAgent('bug-fixer', task());
    need(`${BUG}/fix-summary.md`);
    gates.push(`fix: ${fixerGate(fix.status)}`);

    // 5+6. review cycle. Security (report-only) and tests run in parallel. Any later change to src
    // (security remediation or test repair) sends the cycle round again, so nothing ships unreviewed.
    let secRounds = 0, repairRounds = 0, cycle = 1, testNote = '';
    for (;;) {
      const srcHash = fingerprint();
      const [sec, tests] = await runParallel([['security-verifier', task()], ['unit-test-generator', task(testNote)]]);
      need(`${BUG}/security-report.md`); need(`${BUG}/test-report.md`);
      if (fingerprint() !== srcHash) throw new GateError('The report-only stage modified the source (security-verifier must never edit code).');
      scopeCheck();
      const s = securityGate(sec.status);
      gates.push(`review cycle ${cycle}: ${s.text}; ${testGate(tests.status)}; src untouched; scope ok`);
      if (s.n > 0) {
        if (++secRounds > cfg.maxSecurityRounds) throw new GateError(`${s.n} open CRITICAL/HIGH finding(s) remain after ${cfg.maxSecurityRounds} remediation round(s); see ${BUG}/security-report.md`);
        console.log(`> ${s.n} open CRITICAL/HIGH finding(s): bug-fixer applies the security report (round ${secRounds})`);
        const r = await runAgent('bug-fixer', task(`Security remediation: apply ONLY the OPEN CRITICAL/HIGH remediations from ${BUG}/security-report.md. Append a Repair section to fix-summary.md, then give your status.`));
        gates.push(`security remediation ${secRounds}: ${fixerGate(r.status)}`);
        testNote = 'Security fixes were applied. Add tests for them in NEW files only (e.g. tests/<module>.security.test.js).';
        cycle++; continue;
      }
      const t = runTests(ROOT, { cfg });
      if (t.status !== 0) {
        if (++repairRounds > cfg.maxRepairRounds) throw new GateError(`Final tests still failing after ${cfg.maxRepairRounds} repair round(s):\n${tail(t, 1500)}`);
        console.log(`> final tests failed: bug-fixer repairs the source (round ${repairRounds})`);
        const r = await runAgent('bug-fixer', task(`Repair: the test command fails after the review stage. Fix the SOURCE (never the tests). Append a Repair section to fix-summary.md. Output tail:\n${tail(t, 2500)}`));
        gates.push(`test repair ${repairRounds}: ${fixerGate(r.status)}`);
        testNote = 'The source was repaired after a failing test run. Add tests in NEW files only, and only if the repair changed behaviour.';
        cycle++; continue;
      }
      gates.push('final tests: pass');
      break;
    }

    // 7. regression check
    if (cfg.regressionCheck) gates.push(`regression check: ${regressionCheck(base)}`);
  } catch (e) {
    killAll();
    const outcome = e instanceof GateError ? 'GATE FAILED' : 'STAGE FAILED';
    console.error(`\n✘ ${e.message}`); gates.push(`STOPPED: ${e.message.split('\n')[0]}`);
    writeSummary(gates, outcome); process.exit(e instanceof GateError ? 2 : 1);
  }
  writeSummary(gates, 'PASSED');
})();
