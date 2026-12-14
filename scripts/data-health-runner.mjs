#!/usr/bin/env node

/**
 * 每日数据面日报 runner。
 *
 * 每次都尝试生成三份报告，再执行健康检查。GSC 失败只告警，
 * GA4、Supabase 或健康检查失败时巡检返回非零退出码。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');
const NODE = process.execPath;
const OUT_DIR = path.join(ROOT, 'outputs', 'data-health');

const STEPS = [
  { name: 'ga4', script: 'scripts/ga4-report.mjs' },
  { name: 'gsc', script: 'scripts/gsc-report.mjs', optional: true },
  { name: 'supabase', script: 'scripts/supabase-conversion-report.mjs' }
];

function runStep({ name, script, optional }, spawn) {
  const result = spawn(NODE, [script], {
    cwd: ROOT,
    env: process.env,
    encoding: 'utf8',
    timeout: 15 * 60 * 1000
  });
  const status = result.status ?? 1;
  const tail = (result.stderr || result.stdout || '')
    .trim()
    .split('\n')
    .slice(-3)
    .join('\n');
  return { name, optional, status, tail };
}

export async function runDataHealth({
  outDir = OUT_DIR,
  spawn = spawnSync
} = {}) {
  await fs.mkdir(outDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const results = STEPS.map((step) => runStep(step, spawn));

  const health = spawn(NODE, ['scripts/data-health-check.mjs', '--days', '2'], {
    cwd: ROOT,
    env: process.env,
    encoding: 'utf8'
  });
  const healthStatus = health.status ?? 1;
  const failures = results.filter((step) => step.status !== 0);
  const failedSteps = failures.filter((step) => !step.optional);
  const optionalFailures = failures.filter((step) => step.optional);
  const healthFailed = healthStatus !== 0;

  const diagnostic = ({ name, status, tail }) => ({ name, status, tail });
  const alert = {
    generatedAt: startedAt,
    failed: failedSteps.length > 0 || healthFailed,
    steps: results.map(({ name, status }) => ({ name, status })),
    healthStatus,
    healthTail: health.stdout?.trim().split('\n').slice(-8).join('\n') || '',
    failedStepTails: failedSteps.map(diagnostic),
    optionalFailures: optionalFailures.map(diagnostic)
  };

  await fs.writeFile(
    path.join(outDir, 'alert.json'),
    JSON.stringify(alert, null, 2)
  );

  const lines = [
    `# 数据面日报 ${startedAt}`,
    ...results.map(({ name, status, optional }) => {
      const label = optional ? 'WARN' : 'FAIL';
      return `${name}: ${status === 0 ? 'PASS' : `${label}(${status})`}`;
    }),
    `health: ${healthFailed ? 'FAIL' : 'PASS'}`,
    ...failures.flatMap((step) => [`--- ${step.name} tail ---`, step.tail]),
    ...(healthFailed ? ['--- health check tail ---', alert.healthTail] : [])
  ];
  const output = lines.join('\n');
  await fs.appendFile(path.join(outDir, 'health.log'), `${output}\n\n`);

  return { output, exitCode: alert.failed ? 1 : 0 };
}

if (import.meta.main) {
  try {
    const { output, exitCode } = await runDataHealth();
    console.log(output);
    process.exitCode = exitCode;
  } catch (error) {
    console.error('[data-health-runner] failed:', error);
    process.exitCode = 1;
  }
}
