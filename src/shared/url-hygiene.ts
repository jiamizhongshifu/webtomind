export const RECOVERY_QUERY_PARAM = '_wtm_recovery';

export const OAUTH_ERROR_QUERY_PARAMS = [
  'error',
  'error_code',
  'error_description'
] as const;

export const TRANSIENT_NON_INDEXABLE_QUERY_PARAMS = new Set<string>([
  RECOVERY_QUERY_PARAM,
  ...OAUTH_ERROR_QUERY_PARAMS
]);

const STANDARD_OAUTH_ERROR_VALUES = new Set([
  'invalid_request',
  'access_denied',
  'unauthorized_client',
  'unsupported_response_type',
  'invalid_scope',
  'server_error',
  'temporarily_unavailable',
  'invalid_grant',
  'login_required',
  'interaction_required',
  'consent_required'
]);

export interface OAuthCallbackErrorParams {
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export function hasOAuthErrorParams(searchParams: URLSearchParams): boolean {
  const errorCode = searchParams.get('error_code')?.trim();
  const errorDescription = searchParams.get('error_description')?.trim();
  if (errorCode || errorDescription) {
    return true;
  }
  const error = searchParams.get('error')?.trim().toLowerCase();
  return Boolean(error && STANDARD_OAUTH_ERROR_VALUES.has(error));
}

export function extractOAuthErrorParams(
  searchParams: URLSearchParams,
  hash = ''
): OAuthCallbackErrorParams | null {
  const fromSearch = readOAuthErrorFromParams(searchParams);
  if (fromSearch) return fromSearch;

  const trimmedHash = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!trimmedHash || !trimmedHash.includes('=')) {
    return null;
  }
  return readOAuthErrorFromParams(new URLSearchParams(trimmedHash));
}

function readOAuthErrorFromParams(
  params: URLSearchParams
): OAuthCallbackErrorParams | null {
  const error = params.get('error')?.trim() || null;
  const errorCode = params.get('error_code')?.trim() || null;
  const errorDescription = params.get('error_description')?.trim() || null;
  if (!error && !errorCode && !errorDescription) {
    return null;
  }
  return {
    error,
    errorCode,
    errorDescription
  };
}

export function buildOAuthCallbackErrorSearch(
  searchParams: URLSearchParams
): string {
  const next = new URLSearchParams();
  for (const key of OAUTH_ERROR_QUERY_PARAMS) {
    const value = searchParams.get(key);
    if (value) {
      next.set(key, value);
    }
  }
  if (searchParams.get('from') === 'extension') {
    next.set('from', 'extension');
  }
  const serialized = next.toString();
  return serialized ? `?${serialized}` : '';
}

export function stripTransientSearchParams(
  searchParams: URLSearchParams,
  options: { stripOAuthErrors?: boolean } = {}
): { searchParams: URLSearchParams; changed: boolean } {
  const stripOAuthErrors = options.stripOAuthErrors !== false;
  const next = new URLSearchParams(searchParams.toString());
  let changed = false;

  if (next.has(RECOVERY_QUERY_PARAM)) {
    next.delete(RECOVERY_QUERY_PARAM);
    changed = true;
  }

  if (stripOAuthErrors) {
    for (const key of OAUTH_ERROR_QUERY_PARAMS) {
      if (next.has(key)) {
        next.delete(key);
        changed = true;
      }
    }
  }

  return { searchParams: next, changed };
}

export function cleanCanonicalUrl(value: string): string {
  try {
    const url = new URL(value, 'https://webtomind.com');
    const { searchParams } = stripTransientSearchParams(url.searchParams);
    url.search = searchParams.toString();
    url.hash = '';
    return url.toString();
  } catch {
    return value.split('#', 1)[0];
  }
}
