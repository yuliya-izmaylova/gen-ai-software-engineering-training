'use strict';
// Shared configuration loader for the runner and the sandboxed test runner.
const fs = require('node:fs');
const path = require('node:path');

const HOME = path.join(__dirname, '..');                 // where agents/, skills/, schemas/ live

function loadConfig(root) {
  const file = [root, HOME].map((d) => path.join(d, 'pipeline.config.json')).find((f) => fs.existsSync(f));
  return {
    srcDirs: ['src'], testDirs: ['tests'], testCommand: 'npm test', bugsDir: 'context/bugs',
    testFileCommand: 'node --test {file}',               // runs ONE test file (regression check, agents)
    assertionPattern: 'AssertionError|ERR_ASSERTION',    // output meaning "failed by assertion", not a crash
    testSandbox: 'auto',                                 // auto | os | copy | off
    maxSecurityRounds: 1, maxRepairRounds: 1, regressionCheck: true, requireGreenBaseline: true, maxTotalUsd: 0,
    ...(file ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}),
  };
}

module.exports = { HOME, loadConfig };
