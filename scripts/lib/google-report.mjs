import fs from 'node:fs/promises';
import path from 'node:path';
import { BetaAnalyticsDataClient } from '@google-analytics/data';
import { loadRuntimeEnv } from './runtime-env.mjs';

export function googleReportClient(
  scope = 'analytics.readonly',
  prefix = 'GA4'
) {
  loadRuntimeEnv();
  const encoded =
    process.env[`${prefix}_SERVICE_ACCOUNT_JSON_B64`] ||
    process.env.GA4_SERVICE_ACCOUNT_JSON_B64;
  const raw = encoded
    ? Buffer.from(encoded, 'base64').toString('utf8')
    : process.env[`${prefix}_SERVICE_ACCOUNT_JSON`] ||
      process.env.GA4_SERVICE_ACCOUNT_JSON;
  let credentials;
  try {
    credentials = raw ? JSON.parse(raw) : undefined;
  } catch {
    throw new Error('Invalid Google service-account JSON (content omitted)');
  }
  return new BetaAnalyticsDataClient({
    ...(credentials ? { credentials } : {}),
    scopes: [`https://www.googleapis.com/auth/${scope}`]
  });
}

export function reportWindow(
  timeZone,
  days = 30,
  lagDays = 1,
  now = new Date()
) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
  const end = new Date(`${today}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() - lagDays);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10)
  };
}

export async function saveGoogleReport(kind, report) {
  const directory = path.resolve(
    'outputs',
    kind,
    report.generatedAt.slice(0, 10)
  );
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const destination = path.join(directory, `${kind}-report.json`);
  const temporary = `${destination}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(report, null, 2), {
    mode: 0o600
  });
  await fs.rename(temporary, destination);
  console.log(`${kind.toUpperCase()} report saved: ${destination}`);
}

export function ga4Rows(report) {
  return (report.rows || []).map((row) =>
    Object.fromEntries([
      ...(report.dimensionHeaders || []).map((header, index) => [
        header.name,
        row.dimensionValues?.[index]?.value || ''
      ]),
      ...(report.metricHeaders || []).map((header, index) => [
        header.name,
        Number(row.metricValues?.[index]?.value || 0)
      ])
    ])
  );
}

export function ga4Quality(totals, notSet, events) {
  const sessions = Number(totals.sessions || 0);
  const starts = Number(
    events.find((row) => row.eventName === 'session_start')?.eventCount || 0
  );
  const views = Number(
    events.find((row) => row.eventName === 'page_view')?.eventCount || 0
  );
  const share = sessions ? Number(notSet.sessions || 0) / sessions : null;
  const ratio = starts ? views / starts : null;
  const blockingReasons = [];
  if (share === null) blockingReasons.push('No sessions available');
  else if (share > 0.05)
    blockingReasons.push('(not set) landing sessions exceed 5%');
  if (ratio === null || ratio < 0.8)
    blockingReasons.push('page_view/session_start below 0.8 or unavailable');
  return {
    status: blockingReasons.length ? 'degraded' : 'usable',
    blockingReasons,
    notSetLandingSessionShare: share,
    pageViewPerSessionStart: ratio,
    thresholds: {
      notSetLandingSessionShare: 0.05,
      minPageViewPerSessionStart: 0.8
    }
  };
}

const MAX_ERROR_MESSAGE_LENGTH = 240;
const MAX_ERROR_TOKEN_LENGTH = 64;
const MAX_ERROR_REASONS = 3;
const GENERIC_AUTH_WORDS = new Set([
  'token',
  'auth',
  'authentication',
  'credential',
  'credentials',
  'header',
  'headers'
]);

function sanitizeErrorText(value, maxLength = MAX_ERROR_MESSAGE_LENGTH) {
  if (value === null || value === undefined) return '';
  let text = String(value);

  // Strip PEM private key blocks (multi-line, escaped, or truncated)
  text = text.replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/gi,
    '[REDACTED]'
  );

  // Redact sensitive JSON string values (including escaped quotes)
  text = text.replace(
    /("(?:private_key|private_key_id|client_secret|access_token|refresh_token|id_token|api_key|apikey|authorization|x-api-key|assertion|password|secret|token)"\s*:\s*")([^"\\]*(?:\\.[^"\\]*)*)(")/gi,
    '$1[REDACTED]$3'
  );

  // Redact Authorization headers (optional Bearer/Basic/Token prefix, quoted or unquoted)
  text = text.replace(
    /(\bauthorization\s*[:=]\s*)(?:["'](?:(?:bearer|basic|token)\s+)?[^"']*["']|(?:(?:bearer|basic|token)\s+)?[^\s,;}"']+)/gi,
    '$1[REDACTED]'
  );

  // Redact standalone Bearer tokens without touching prose like "Bearer token"
  text = text.replace(
    /(\bbearer\s+)([A-Za-z0-9\-._~+/]+=*)/gi,
    (match, prefix, candidate) => {
      if (GENERIC_AUTH_WORDS.has(candidate.toLowerCase())) return match;
      return `${prefix}[REDACTED]`;
    }
  );

  // Redact standalone Basic base64 credentials without touching prose like "Basic authentication"
  text = text.replace(
    /(\bbasic\s+)([A-Za-z0-9+/]{12,}={0,2})/gi,
    (match, prefix, candidate) => {
      if (!/[0-9+/=]/.test(candidate)) return match;
      return `${prefix}[REDACTED]`;
    }
  );

  // Redact sensitive URL query parameters
  text = text.replace(
    /([?&](?:access_token|refresh_token|id_token|key|api_key|apikey|client_secret|token|assertion)=)([^&\s"'<>]+)/gi,
    '$1[REDACTED]'
  );

  // Redact sensitive key=value or key: value pairs
  text = text.replace(
    /(\b(?:private_key|private_key_id|client_secret|access_token|refresh_token|id_token|api_key|apikey|x-api-key|assertion|password|secret)\s*[:=]\s*)(?:["'][^"']*["']|[^\s,;}"'&]+)/gi,
    '$1[REDACTED]'
  );

  // Redact Google OAuth access tokens, Google API keys, and JWTs
  text = text.replace(/\bya29\.[A-Za-z0-9._-]{10,}\b/g, '[REDACTED]');
  text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED]');
  text = text.replace(
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    '[REDACTED]'
  );

  text = text
    .replace(/[\r\n\t\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';
  if (text.length > maxLength) {
    return `${text.slice(0, maxLength - 3).trimEnd()}...`;
  }
  return text;
}

function parseResponseData(error) {
  const raw = error?.response?.data;
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

function validHttpStatus(value) {
  const num = Number(value);
  return Number.isInteger(num) && num >= 100 && num <= 599 ? num : null;
}

function collectReasons(error, responseData, apiError) {
  const candidates = [];
  const push = (value) => {
    if (typeof value !== 'string') return;
    const cleaned = sanitizeErrorText(value, MAX_ERROR_TOKEN_LENGTH);
    if (cleaned && !candidates.includes(cleaned)) {
      candidates.push(cleaned);
    }
  };

  if (Array.isArray(apiError?.details)) {
    for (const detail of apiError.details) push(detail?.reason);
  }
  if (Array.isArray(error?.statusDetails)) {
    for (const detail of error.statusDetails) push(detail?.reason);
  }
  if (Array.isArray(apiError?.errors)) {
    for (const item of apiError.errors) push(item?.reason);
  }
  if (Array.isArray(error?.errors)) {
    for (const item of error.errors) push(item?.reason);
  }
  push(error?.reason);
  if (typeof responseData?.error === 'string') {
    push(responseData.error);
  }

  return candidates.slice(0, MAX_ERROR_REASONS);
}

export function formatGoogleReportError(error) {
  if (error === null || error === undefined) return 'Unknown error';
  if (typeof error !== 'object') {
    return sanitizeErrorText(error) || 'Unknown error';
  }

  const responseData = parseResponseData(error);
  const apiError =
    responseData?.error &&
    typeof responseData.error === 'object' &&
    !Array.isArray(responseData.error)
      ? responseData.error
      : null;

  const httpStatus =
    validHttpStatus(error.response?.status) ??
    validHttpStatus(error.status) ??
    validHttpStatus(apiError?.code);

  const errorCode =
    httpStatus === null &&
    (typeof error.code === 'string' || typeof error.code === 'number')
      ? sanitizeErrorText(error.code, MAX_ERROR_TOKEN_LENGTH)
      : '';

  const apiStatus =
    typeof apiError?.status === 'string'
      ? sanitizeErrorText(apiError.status, MAX_ERROR_TOKEN_LENGTH)
      : '';

  const reasons = collectReasons(error, responseData, apiError);

  const rawMessage =
    (typeof apiError?.message === 'string' && apiError.message) ||
    (typeof responseData?.error_description === 'string' &&
      responseData.error_description) ||
    (typeof apiError?.errors?.[0]?.message === 'string' &&
      apiError.errors[0].message) ||
    (typeof error.errors?.[0]?.message === 'string' &&
      error.errors[0].message) ||
    (typeof error.message === 'string' && error.message) ||
    (typeof error.details === 'string' && error.details) ||
    '';

  const message = sanitizeErrorText(rawMessage, MAX_ERROR_MESSAGE_LENGTH);

  const parts = [];
  if (httpStatus !== null) {
    parts.push(`HTTP ${httpStatus}`);
  } else if (errorCode) {
    parts.push(`code=${errorCode}`);
  }
  if (apiStatus) {
    parts.push(`status=${apiStatus}`);
  }
  if (reasons.length > 0) {
    parts.push(`reason=${reasons.join(',')}`);
  }
  if (message && message !== String(httpStatus) && message !== errorCode) {
    parts.push(message);
  }

  return parts.length > 0 ? parts.join(' | ') : 'Unknown error';
}
