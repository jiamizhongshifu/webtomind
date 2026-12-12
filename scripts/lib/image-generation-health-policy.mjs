function asRate(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : null;
}

function readRate(value, fallback) {
  const parsed = asRate(value);
  return parsed === null ? fallback : parsed;
}

function readCount(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

export function getImageGenerationHealthPolicy(env = process.env) {
  return {
    maxFailureRate: readRate(env.IMAGE_HEALTH_MAX_FAILURE_RATE, 0.1),
    targetFailureRate: readRate(env.IMAGE_HEALTH_TARGET_FAILURE_RATE, 0.1),
    routeWarningMinAttempts: readCount(
      env.IMAGE_HEALTH_ROUTE_WARNING_MIN_ATTEMPTS,
      20
    ),
    routeWarningMinSuccessRate: readRate(
      env.IMAGE_HEALTH_ROUTE_WARNING_MIN_SUCCESS_RATE,
      0.5
    )
  };
}

/**
 * Pick the health report used by the release gate.
 *
 * The release gate asks for a 7-day window, but a quiet week (zero image
 * tasks) yields `insufficient_sample`, which is not evidence of a
 * regression. When the short window saw no activity at all and the 30-day
 * window is observed, use the longer window and surface a warning. A short
 * window with *some* recent tasks still blocks: that is ambiguous evidence,
 * not an absence of evidence.
 */
export function selectReleaseHealthReport({
  releaseHealth,
  longWindowHealth,
  allowLongWindowFallback = true
} = {}) {
  if (releaseHealth?.ok) {
    return { report: releaseHealth, fallback: null };
  }

  const noRecentActivity =
    releaseHealth?.status === 'insufficient_sample' &&
    (releaseHealth?.sampleSize ?? 0) === 0;
  const longWindowObserved =
    longWindowHealth?.ok && longWindowHealth?.status === 'observed';

  if (allowLongWindowFallback && noRecentActivity && longWindowObserved) {
    return {
      report: longWindowHealth,
      fallback: {
        fromDays: releaseHealth.windowDays,
        toDays: longWindowHealth.windowDays,
        sampleSize: longWindowHealth.sampleSize
      }
    };
  }

  return { report: releaseHealth, fallback: null };
}

/**
 * A window with zero completed image tasks is a quiet period, not a measured
 * regression. Relaxed on 2026-12-10 so a release can deploy while image
 * generation has been idle. A small but nonzero sample, or a failed read
 * (`unavailable`), still blocks.
 */
export function isQuietInsufficientSample(report) {
  return (
    report?.status === 'insufficient_sample' &&
    (report.sampleSize ?? 0) === 0
  );
}

export function evaluateImageGenerationHealth(report, policy = {}) {
  const effectivePolicy = {
    ...getImageGenerationHealthPolicy({}),
    ...policy
  };
  const blockers = [];
  const warnings = [];

  if (!report?.ok) {
    if (isQuietInsufficientSample(report)) {
      warnings.push({
        class: 'image_health_quiet_window',
        detail:
          'No completed image generation tasks in the observation window. This is a quiet period, not a measured regression, so it does not block the release.'
      });
      return { ok: true, blockers, warnings, policy: effectivePolicy };
    }
    blockers.push({
      class: 'image_health_unavailable',
      detail: `Observed image generation facts are ${report?.status || 'unknown'}.`
    });
    return { ok: false, blockers, warnings, policy: effectivePolicy };
  }

  const breakdown = report.failureBreakdown;
  const policyRefusals = Number(breakdown?.policyRefusals || 0);
  // Moderation refusals are a product decision, not a reliability failure.
  // Prefer the technical rate over the non-policy cohort when the breakdown
  // is present; fall back to the raw rate for older reports.
  const failureRate = asRate(
    breakdown?.technicalFailureRateAmongNonPolicyTasks ??
      breakdown?.technicalFailureRate ??
      report.failureRate
  );
  if (failureRate === null) {
    blockers.push({
      class: 'image_failure_rate_unavailable',
      detail:
        'No measured failure rate is available; reliability has not been verified.'
    });
  }
  if (failureRate !== null && failureRate > effectivePolicy.maxFailureRate) {
    blockers.push({
      class: 'image_failure_rate_above_release_ceiling',
      detail: `${(failureRate * 100).toFixed(1)}% exceeds the release ceiling of ${(effectivePolicy.maxFailureRate * 100).toFixed(1)}%.`
    });
  } else if (
    failureRate !== null &&
    failureRate > effectivePolicy.targetFailureRate
  ) {
    warnings.push({
      class: 'image_failure_rate_above_target',
      detail: `${(failureRate * 100).toFixed(1)}% exceeds the reliability target of ${(effectivePolicy.targetFailureRate * 100).toFixed(1)}%.`
    });
  }

  if (policyRefusals > 0) {
    warnings.push({
      class: 'image_moderation_refusals_excluded',
      detail: `${policyRefusals} task(s) were refused by content moderation and are excluded from the reliability rate.`
    });
  }

  if (report.chargedFailures > 0 && report.failureRefundCompliance !== 1) {
    blockers.push({
      class: 'image_refund_ledger_incomplete',
      detail: `${report.refundedChargedFailures || 0}/${report.chargedFailures} charged failures have matching refund ledger facts.`
    });
  }

  const paidFailureRate = asRate(report.enqueueEntitlements?.paidFailureRate);
  if (paidFailureRate !== null && paidFailureRate > 0.05) {
    blockers.push({
      class: 'paid_image_failure_rate_above_target',
      detail: `${(paidFailureRate * 100).toFixed(1)}% paid-cohort failures exceed the 5% target.`
    });
  } else if (paidFailureRate === null) {
    warnings.push({
      class: 'paid_image_reliability_unverified',
      detail:
        'Insufficient task-time paid-cohort samples; the 95% paid success target is not certified.'
    });
  }

  for (const route of report.attempts?.byRoute || []) {
    const routeSuccessRate = asRate(route.successRate);
    if (
      route.total >= effectivePolicy.routeWarningMinAttempts &&
      routeSuccessRate !== null &&
      routeSuccessRate < effectivePolicy.routeWarningMinSuccessRate
    ) {
      warnings.push({
        class: 'image_provider_route_below_target',
        route: route.key,
        detail: `${route.succeeded}/${route.total} attempts succeeded.`
      });
    }
  }

  return {
    ok: blockers.length === 0,
    blockers,
    warnings,
    policy: effectivePolicy
  };
}
