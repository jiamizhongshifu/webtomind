import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  evaluateConversionReport,
  runDataHealthCheck
} from './data-health-check.mjs';

const NOW = new Date('2026-12-14T08:00:00Z').getTime();
const FRESH_GENERATED_AT = '2026-12-14T07:30:00Z';

function buildConversionReport(overrides = {}) {
  return {
    generatedAt: FRESH_GENERATED_AT,
    taskOutcomes: {
      basis: 'canonical_task_outcomes',
      image: {
        succeeded: 95,
        failed: 5,
        cancelled: 0,
        successRate: 0.95
      },
      video: {
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        successRate: null
      }
    },
    conversionHealth: {
      generation: {
        failureCategories: {}
      },
      checkout: {
        succeededOrders: 2,
        expiredOrders: 0
      }
    },
    ...overrides
  };
}

test('warns when image generation tasks are zero in the lookback window', () => {
  const result = evaluateConversionReport(
    buildConversionReport({
      taskOutcomes: {
        image: {
          succeeded: 0,
          failed: 0,
          cancelled: 0,
          successRate: null
        }
      }
    }),
    { date: '2026-12-14', now: NOW }
  );

  assert.deepEqual(result.failures, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /图片生成任务为 0/);
  assert.match(result.warnings[0], /生图入口|上游链路/);
});

test('warns when all image generation tasks were cancelled (zero completed)', () => {
  const result = evaluateConversionReport(
    buildConversionReport({
      taskOutcomes: {
        image: {
          succeeded: 0,
          failed: 0,
          cancelled: 3,
          successRate: null
        }
      }
    }),
    { date: '2026-12-14', now: NOW }
  );

  assert.deepEqual(result.failures, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /已完成任务为 0/);
  assert.match(result.warnings[0], /3 取消/);
});

test('warns when image generation success rate is between 40% and 90%', () => {
  for (const [succeeded, failed, rate] of [
    [4, 6, 0.4],
    [75, 25, 0.75]
  ]) {
    const result = evaluateConversionReport(
      buildConversionReport({
        taskOutcomes: {
          image: {
            succeeded,
            failed,
            cancelled: 0,
            successRate: rate
          }
        }
      }),
      { date: '2026-12-14', now: NOW }
    );

    assert.deepEqual(result.failures, []);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /未达 90% 目标/);
  }
});

test('fails when image generation success rate is below 40%', () => {
  for (const [succeeded, failed, rate] of [
    [0, 5, 0],
    [39, 61, 0.39]
  ]) {
    const result = evaluateConversionReport(
      buildConversionReport({
        taskOutcomes: {
          image: {
            succeeded,
            failed,
            cancelled: 0,
            successRate: rate
          }
        }
      }),
      { date: '2026-12-14', now: NOW }
    );

    assert.equal(result.failures.length, 1);
    assert.match(result.failures[0], /低于 40% 应急门槛/);
    assert.deepEqual(result.warnings, []);
  }
});

test('passes cleanly when image generation success rate is at least 90%', () => {
  for (const [succeeded, failed, rate] of [
    [9, 1, 0.9],
    [95, 5, 0.95]
  ]) {
    const result = evaluateConversionReport(
      buildConversionReport({
        taskOutcomes: {
          image: {
            succeeded,
            failed,
            cancelled: 0,
            successRate: rate
          }
        }
      }),
      { date: '2026-12-14', now: NOW }
    );

    assert.deepEqual(result.failures, []);
    assert.deepEqual(result.warnings, []);
  }
});

test('fails when taskOutcomes is missing without emitting a zero-task warning', () => {
  const result = evaluateConversionReport(
    buildConversionReport({ taskOutcomes: undefined }),
    { date: '2026-12-14', now: NOW }
  );

  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /任务表成功率不可用/);
  assert.deepEqual(result.warnings, []);
});

test('runDataHealthCheck surfaces zero-task warning in report output with exit code 0', async () => {
  const tempRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), 'webtomind-data-health-')
  );
  try {
    const dated = '2026-12-14';
    await fs.mkdir(path.join(tempRoot, 'outputs', 'ga4', dated), {
      recursive: true
    });
    await fs.mkdir(path.join(tempRoot, 'outputs', 'gsc', dated), {
      recursive: true
    });
    await fs.mkdir(path.join(tempRoot, 'outputs', 'conversion', dated), {
      recursive: true
    });

    await fs.writeFile(
      path.join(tempRoot, 'outputs', 'ga4', dated, 'ga4-report.json'),
      JSON.stringify({
        generatedAt: FRESH_GENERATED_AT,
        dataQuality: {
          status: 'usable',
          notSetLandingSessionShare: 0.02,
          thresholds: { notSetLandingSessionShare: 0.1 },
          pageViewPerSessionStart: 1.5
        }
      })
    );
    await fs.writeFile(
      path.join(tempRoot, 'outputs', 'gsc', dated, 'gsc-report.json'),
      JSON.stringify({
        generatedAt: FRESH_GENERATED_AT,
        totals: { current: { impressions: 1200, clicks: 80 } }
      })
    );
    await fs.writeFile(
      path.join(
        tempRoot,
        'outputs',
        'conversion',
        dated,
        'supabase-conversion-report.json'
      ),
      JSON.stringify(
        buildConversionReport({
          taskOutcomes: {
            image: {
              succeeded: 0,
              failed: 0,
              cancelled: 0,
              successRate: null
            }
          }
        })
      )
    );

    const result = await runDataHealthCheck({
      rootDir: tempRoot,
      days: 2,
      now: NOW
    });
    assert.equal(result.ok, true);
    assert.equal(result.exitCode, 0);
    assert.deepEqual(result.failures, []);
    assert.equal(result.warnings.length, 1);
    assert.match(result.output, /## 警告/);
    assert.match(result.output, /图片生成任务为 0/);
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});
