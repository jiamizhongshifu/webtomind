import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runDataHealth } from './data-health-runner.mjs';
import { formatGoogleReportError } from './lib/google-report.mjs';

const scripts = {
  'scripts/ga4-report.mjs': 'ga4',
  'scripts/gsc-report.mjs': 'gsc',
  'scripts/supabase-conversion-report.mjs': 'supabase',
  'scripts/data-health-check.mjs': 'health'
};

async function run(t, overrides = {}) {
  const outDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'data-health-runner-')
  );
  t.after(() => fs.rm(outDir, { recursive: true, force: true }));
  const calls = [];
  const { output, exitCode } = await runDataHealth({
    outDir,
    spawn(_, [script]) {
      const name = scripts[script];
      calls.push(name);
      return overrides[name] ?? { status: 0 };
    }
  });
  assert.deepEqual(calls, ['ga4', 'gsc', 'supabase', 'health']);
  const alert = JSON.parse(
    await fs.readFile(path.join(outDir, 'alert.json'), 'utf8')
  );
  const log = await fs.readFile(path.join(outDir, 'health.log'), 'utf8');
  assert.equal(log.trim(), output);
  return { alert, log, exitCode };
}

test('GSC failure preserves sanitized diagnostics without failing the run', async (t) => {
  const diagnostic = formatGoogleReportError({
    response: {
      status: 403,
      data: {
        error: {
          status: 'PERMISSION_DENIED',
          details: [{ reason: 'SERVICE_DISABLED' }],
          message:
            'Search Console disabled. Authorization: Bearer fake-test-credential'
        }
      }
    }
  });
  const tail = `[gsc-report] ${diagnostic}`;
  const { alert, log, exitCode } = await run(t, {
    gsc: { status: 1, stderr: tail + '\n' }
  });
  assert.equal(exitCode, 0);
  assert.equal(alert.failed, false);
  assert.deepEqual(alert.steps[1], { name: 'gsc', status: 1 });
  assert.deepEqual(alert.failedStepTails, []);
  assert.deepEqual(alert.optionalFailures, [{ name: 'gsc', status: 1, tail }]);
  assert.match(log, /gsc: WARN\(1\)/);
  assert.match(log, /HTTP 403 .*SERVICE_DISABLED.*Search Console disabled/);
  assert.doesNotMatch(log, /fake-test-credential/);
});

for (const name of ['ga4', 'supabase', 'health']) {
  test(`${name} failure blocks the run`, async (t) => {
    const { alert, log, exitCode } = await run(t, {
      [name]: { status: 1, stdout: 'report failed' }
    });
    assert.equal(exitCode, 1);
    assert.equal(alert.failed, true);
    assert.deepEqual(alert.optionalFailures, []);
    assert.ok(log.includes(`${name}: FAIL`));
    if (name === 'health') {
      assert.equal(alert.healthStatus, 1);
      assert.equal(alert.healthTail, 'report failed');
    } else {
      assert.deepEqual(alert.failedStepTails, [
        { name, status: 1, tail: 'report failed' }
      ]);
    }
  });
}

test('all steps pass without warnings', async (t) => {
  const { alert, log, exitCode } = await run(t);
  assert.equal(exitCode, 0);
  assert.equal(alert.failed, false);
  assert.deepEqual(alert.failedStepTails, []);
  assert.deepEqual(alert.optionalFailures, []);
  assert.match(log, /gsc: PASS/);
  assert.doesNotMatch(log, /WARN|FAIL/);
});
