import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatGoogleReportError,
  ga4Quality,
  reportWindow
} from './lib/google-report.mjs';
test('uses calendar days in the source timezone, including DST boundary', () => {
  assert.deepEqual(
    reportWindow(
      'America/Los_Angeles',
      30,
      3,
      new Date('2026-03-09T02:00:00Z')
    ),
    { startDate: '2026-02-04', endDate: '2026-03-05' }
  );
});
test('does not turn missing denominators into a usable report', () => {
  assert.equal(ga4Quality({}, {}, []).status, 'degraded');
  const good = ga4Quality({ sessions: 100 }, { sessions: 4 }, [
    { eventName: 'page_view', eventCount: 180 },
    { eventName: 'session_start', eventCount: 100 }
  ]);
  assert.equal(good.status, 'usable');
  assert.equal(good.notSetLandingSessionShare, 0.04);
  assert.equal(good.pageViewPerSessionStart, 1.8);
});

test('formats 403 SERVICE_DISABLED errors with status, reasons and concise single-line message', () => {
  const error = Object.assign(new Error('Request failed with status code 403'), {
    code: '403',
    response: {
      status: 403,
      data: {
        error: {
          code: 403,
          status: 'PERMISSION_DENIED',
          message:
            'Google Search Console API has not been used in project 123456789 before or it is disabled.\nEnable it by visiting https://console.developers.google.com/apis/api/searchconsole.googleapis.com/overview?project=123456789 then retry. If you enabled this API recently, wait a few minutes for the action to propagate to our systems and retry.',
          errors: [
            {
              domain: 'usageLimits',
              reason: 'accessNotConfigured',
              message: 'Google Search Console API is disabled.'
            }
          ],
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
              reason: 'SERVICE_DISABLED',
              domain: 'googleapis.com'
            }
          ]
        }
      }
    }
  });

  const formatted = formatGoogleReportError(error);
  assert.equal(formatted.includes('\n'), false);
  assert.match(formatted, /^HTTP 403 \| status=PERMISSION_DENIED \| reason=SERVICE_DISABLED,accessNotConfigured \| /);
  assert.match(formatted, /Google Search Console API has not been used in project 123456789/);
  assert.equal(formatted.endsWith('...'), true);
  assert.ok(formatted.length <= 340);
});

test('formats 403 site permission errors with forbidden reason and site message', () => {
  const error = Object.assign(new Error('Request failed with status code 403'), {
    response: {
      status: 403,
      data: {
        error: {
          code: 403,
          message:
            "User does not have sufficient permission for site 'sc-domain:webtomind.com'. See also: https://support.google.com/webmasters/answer/2451999.",
          errors: [
            {
              domain: 'global',
              reason: 'forbidden',
              message:
                "User does not have sufficient permission for site 'sc-domain:webtomind.com'."
            }
          ]
        }
      }
    }
  });

  const formatted = formatGoogleReportError(error);
  assert.equal(formatted.includes('\n'), false);
  assert.equal(
    formatted,
    "HTTP 403 | reason=forbidden | User does not have sufficient permission for site 'sc-domain:webtomind.com'. See also: https://support.google.com/webmasters/answer/2451999."
  );
});

test('formats network timeouts, gRPC errors and plain errors without response', () => {
  const timeoutError = Object.assign(new Error('timeout of 30000ms exceeded'), {
    code: 'ETIMEDOUT'
  });
  assert.equal(
    formatGoogleReportError(timeoutError),
    'code=ETIMEDOUT | timeout of 30000ms exceeded'
  );

  const grpcError = Object.assign(
    new Error('7 PERMISSION_DENIED: User does not have sufficient permissions for this property.'),
    {
      code: 7,
      details: 'User does not have sufficient permissions for this property.',
      statusDetails: [{ reason: 'IAM_PERMISSION_DENIED' }]
    }
  );
  assert.equal(
    formatGoogleReportError(grpcError),
    'code=7 | reason=IAM_PERMISSION_DENIED | 7 PERMISSION_DENIED: User does not have sufficient permissions for this property.'
  );

  assert.equal(
    formatGoogleReportError(new Error('GA4_PROPERTY_ID is required')),
    'GA4_PROPERTY_ID is required'
  );
  assert.equal(formatGoogleReportError(null), 'Unknown error');
});

test('handles JSON string response bodies, OAuth errors and non-JSON 5xx bodies safely', () => {
  const jsonStringError = Object.assign(new Error('Request failed'), {
    response: {
      status: 400,
      data: JSON.stringify({
        error: 'invalid_grant',
        error_description: 'Invalid JWT Signature.'
      })
    }
  });
  assert.equal(
    formatGoogleReportError(jsonStringError),
    'HTTP 400 | reason=invalid_grant | Invalid JWT Signature.'
  );

  const html502Error = Object.assign(
    new Error('Request failed with status code 502'),
    {
      response: {
        status: 502,
        data: '<html><body><h1>502 Bad Gateway</h1></body></html>'
      }
    }
  );
  assert.equal(
    formatGoogleReportError(html502Error),
    'HTTP 502 | Request failed with status code 502'
  );
});

test('redacts credentials, tokens, private keys, Authorization headers and ignores raw request objects', () => {
  const fakePem = [
    ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
    'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQCsecretBody',
    ['-----END', 'PRIVATE KEY-----'].join(' ')
  ].join('\n');
  const fakeOAuthToken = ['ya29', 'a0AfH6SMFakeAccessToken1234567890'].join('.');
  const fakeApiKey = ['AIza', 'SyFakeGoogleApiKey12345678901234567'].join('');
  const fakeJwt = [
    'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9',
    'eyJzdWIiOiJzZXJ2aWNlLWFjY291bnQifQ',
    'c2lnbmF0dXJlMTIzNDU2Nzg5MA'
  ].join('.');

  const cases = [
    {
      label: 'Authorization header and raw request/config fields',
      error: Object.assign(new Error('outer error should not be used'), {
        config: {
          headers: { Authorization: `Bearer ${fakeOAuthToken}` },
          data: { private_key: fakePem, client_secret: 'super-secret-client' }
        },
        request: { headers: { Authorization: `Bearer ${fakeOAuthToken}` } },
        response: {
          status: 401,
          headers: { 'www-authenticate': `Bearer ${fakeOAuthToken}` },
          data: {
            error: {
              code: 401,
              status: 'UNAUTHENTICATED',
              message: `Rejected Authorization: Bearer ${fakeOAuthToken}`
            }
          }
        }
      }),
      forbidden: [fakeOAuthToken, 'super-secret-client', 'MIIEvQIBADAN'],
      expectedPattern: /^HTTP 401 \| status=UNAUTHENTICATED \| Rejected Authorization: \[REDACTED\]$/
    },
    {
      label: 'PEM private key embedded in message',
      error: new Error(`Bad key ${fakePem} in service account`),
      forbidden: ['MIIEvQIBADAN', 'PRIVATE KEY'],
      expectedPattern: /^Bad key \[REDACTED\] in service account$/
    },
    {
      label: 'JSON credential fields in message',
      error: new Error(
        `Invalid payload {"private_key_id":"kid-secret-99","client_secret":"sec-value-42","access_token":"${fakeOAuthToken}"}`
      ),
      forbidden: ['kid-secret-99', 'sec-value-42', fakeOAuthToken],
      expectedPattern: /"private_key_id":"\[REDACTED\]"/
    },
    {
      label: 'URL query secrets, API key and JWT in message',
      error: new Error(
        `Request https://example.com?access_token=${fakeOAuthToken}&key=${fakeApiKey}&project=123 jwt=${fakeJwt}`
      ),
      forbidden: [fakeOAuthToken, fakeApiKey, fakeJwt],
      expectedPattern:
        /access_token=\[REDACTED\]&key=\[REDACTED\]&project=123 jwt=\[REDACTED\]/
    }
  ];

  for (const item of cases) {
    const formatted = formatGoogleReportError(item.error);
    assert.equal(formatted.includes('\n'), false, item.label);
    assert.match(formatted, item.expectedPattern, item.label);
    for (const secret of item.forbidden) {
      assert.equal(
        formatted.includes(secret),
        false,
        `${item.label} leaked secret: ${secret}`
      );
    }
  }
});
