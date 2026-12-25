#!/usr/bin/env node
'use strict';
/**
 * Sandboxed test runner. Test files are written by agents, so running them is running agent code.
 * Every test run in the pipeline (agents, baseline, final tests, regression check) goes through here.
 *
 *   copy: tests run in a throwaway copy of the project (no .git, node_modules symlinked), so they
 *         cannot touch the real src/, tests/ or .git.
 *   os:   copy + an OS sandbox (macOS sandbox-exec): writes only inside the copy, no network.
 *   auto: os where available, otherwise copy (with a warning).   off: run in place (not recommended).
 *
 * CLI (the only shell command agents may run):  node scripts/safe-test.js [--root <dir>] [test-file]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadConfig } = require('./config');

const SKIP = new Set(['.git', '.pipeline', 'node_modules']);

function osSandboxAvailable() {
  return process.platform === 'darwin' && fs.existsSync('/usr/bin/sandbox-exec');
}
function resolveMode(requested) {
  if (requested === 'auto') return osSandboxAvailable() ? 'os' : 'copy';
  if (requested === 'os' && !osSandboxAvailable()) throw new Error('testSandbox "os" needs macOS sandbox-exec; use "copy" or run the pipeline in a container.');
  if (!['os', 'copy', 'off'].includes(requested)) throw new Error(`Unknown testSandbox mode: ${requested}`);
  return requested;
}

// Run `cmd` in `cwd`. In "os" mode the process may write only inside `cwd` and has no network.
function sandboxed(cmd, cwd, mode) {
  const real = fs.realpathSync(cwd);
  const env = { ...process.env, HOME: real, npm_config_cache: path.join(real, '.npm-cache'), npm_config_update_notifier: 'false' };
  if (mode !== 'os') return spawnSync(cmd, { cwd: real, shell: true, encoding: 'utf8', env });
  const q = (p) => p.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  const profile = `(version 1)
(allow default)
(deny file-write*)
(allow file-write* (subpath "${q(real)}") (literal "/dev/null") (regex #"^/dev/tty") (regex #"^/dev/fd/"))
(deny network*)
(allow network* (local unix))`;
  const pf = path.join(real, '.sandbox.sb');
  fs.writeFileSync(pf, profile);
  return spawnSync('/usr/bin/sandbox-exec', ['-f', pf, '/bin/sh', '-c', cmd], { cwd: real, encoding: 'utf8', env });
}

// Copy the project's working tree into a fresh temp dir (node_modules symlinked: read-only under the OS sandbox).
function makeCopy(root) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-test-')));
  for (const e of fs.readdirSync(root)) {
    if (SKIP.has(e)) continue;
    fs.cpSync(path.join(root, e), path.join(tmp, e), { recursive: true, verbatimSymlinks: true });
  }
  if (fs.existsSync(path.join(root, 'node_modules'))) fs.symlinkSync(path.join(root, 'node_modules'), path.join(tmp, 'node_modules'));
  return tmp;
}

// Run the whole suite, or one test file, against the current working tree of `root`.
function runTests(root, { file, cfg = loadConfig(root) } = {}) {
  const mode = resolveMode(cfg.testSandbox);
  if (file && (path.isAbsolute(file) || file.split(/[\\/]/).includes('..') || !cfg.testDirs.some((d) => file.startsWith(d + '/'))))
    return { status: 2, stdout: '', stderr: `safe-test: test file must be a relative path inside ${cfg.testDirs.join(', ')}\n`, mode };
  const cmd = file ? cfg.testFileCommand.replace('{file}', `"${file}"`) : cfg.testCommand;
  if (mode === 'off') return { ...sandboxed(cmd, root, 'off'), mode };
  const tmp = makeCopy(root);
  try { return { ...sandboxed(cmd, tmp, mode), mode }; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = { runTests, sandboxed, resolveMode };

if (require.main === module) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--root');
  const root = path.resolve(i >= 0 ? args.splice(i, 2)[1] : process.cwd());
  const r = runTests(root, { file: args[0] });
  if (r.mode === 'copy') process.stderr.write('safe-test: WARNING no OS sandbox available; tests ran in a copy only.\n');
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  process.stderr.write(`safe-test: sandbox=${r.mode} exit=${r.status}\n`);
  process.exit(r.status ?? 1);
}
