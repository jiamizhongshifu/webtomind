import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOOT_WATCHDOG_SOURCE } from '../boot-watchdog';
import {
  buildOAuthCallbackErrorSearch,
  cleanCanonicalUrl,
  extractOAuthErrorParams,
  hasOAuthErrorParams,
  stripTransientSearchParams
} from '../url-hygiene';

describe('url-hygiene', () => {
  it('detects OAuth callback error queries reliably without matching unrelated query keys', () => {
    expect(
      hasOAuthErrorParams(
        new URLSearchParams(
          'error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired'
        )
      )
    ).toBe(true);
    expect(
      hasOAuthErrorParams(new URLSearchParams('error=access_denied'))
    ).toBe(true);
    expect(
      hasOAuthErrorParams(new URLSearchParams('error_code=flow_state_expired'))
    ).toBe(true);
    expect(
      hasOAuthErrorParams(new URLSearchParams('utm_source=google&sort=latest'))
    ).toBe(false);
    expect(hasOAuthErrorParams(new URLSearchParams('error=custom_flag'))).toBe(
      false
    );
  });

  it('extracts OAuth errors from both query strings and URL hashes', () => {
    expect(
      extractOAuthErrorParams(
        new URLSearchParams(
          'error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired'
        )
      )
    ).toEqual({
      error: 'invalid_request',
      errorCode: 'bad_oauth_state',
      errorDescription: 'OAuth state has expired'
    });

    expect(
      extractOAuthErrorParams(
        new URLSearchParams(),
        '#error=access_denied&error_code=bad_oauth_state&error_description=Denied'
      )
    ).toEqual({
      error: 'access_denied',
      errorCode: 'bad_oauth_state',
      errorDescription: 'Denied'
    });
  });

  it('builds minimal callback error search strings and strips transient params cleanly', () => {
    const raw = new URLSearchParams(
      'error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired&_wtm_recovery=1700000000000&utm_source=google&from=extension'
    );

    expect(buildOAuthCallbackErrorSearch(raw)).toBe(
      '?error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired&from=extension'
    );

    const strippedAll = stripTransientSearchParams(raw);
    expect(strippedAll.changed).toBe(true);
    expect(strippedAll.searchParams.toString()).toBe(
      'utm_source=google&from=extension'
    );

    const strippedRecoveryOnly = stripTransientSearchParams(raw, {
      stripOAuthErrors: false
    });
    expect(strippedRecoveryOnly.changed).toBe(true);
    expect(strippedRecoveryOnly.searchParams.has('_wtm_recovery')).toBe(false);
    expect(strippedRecoveryOnly.searchParams.get('error_code')).toBe(
      'bad_oauth_state'
    );

    expect(
      cleanCanonicalUrl(
        'https://webtomind.com/en-US/prompts?_wtm_recovery=1700000000000&error=invalid_request&error_code=bad_oauth_state#top'
      )
    ).toBe('https://webtomind.com/en-US/prompts');
  });
});

describe('BOOT_WATCHDOG_SOURCE', () => {
  const originalUserAgent = navigator.userAgent;

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
    window.localStorage.clear();
    delete (window as Window & { __WEBTOMIND_APP_MOUNTED__?: boolean })
      .__WEBTOMIND_APP_MOUNTED__;
    Object.defineProperty(window.navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true
    });
    window.history.replaceState(null, '', '/');
  });

  it('strips _wtm_recovery from the browser address bar immediately while preserving acquisition params', () => {
    document.body.innerHTML = '<div id="root"></div>';
    (
      window as Window & { __WEBTOMIND_APP_MOUNTED__?: boolean }
    ).__WEBTOMIND_APP_MOUNTED__ = true;
    window.history.replaceState(
      null,
      '',
      '/en-US/prompts?_wtm_recovery=1770000000000&utm_source=google#gallery'
    );

    new Function(BOOT_WATCHDOG_SOURCE)();

    expect(window.location.pathname).toBe('/en-US/prompts');
    expect(window.location.search).toBe('?utm_source=google');
    expect(window.location.hash).toBe('#gallery');
  });

  it('does not schedule recovery navigation for search engine crawlers', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="root"></div>';
    window.history.replaceState(null, '', '/en-US/prompts');
    Object.defineProperty(window.navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      configurable: true
    });

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    new Function(BOOT_WATCHDOG_SOURCE)();
    vi.advanceTimersByTime(25_000);

    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });

  it('records a recovery attempt for real browsers when the app fails to mount', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="root"></div>';
    window.history.replaceState(null, '', '/en-US/prompts');
    Object.defineProperty(window.navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      configurable: true
    });

    new Function(BOOT_WATCHDOG_SOURCE)();
    vi.advanceTimersByTime(21_000);

    const marker = JSON.parse(
      window.localStorage.getItem('webtomind:boot-watchdog-v1') || 'null'
    );
    expect(marker).toEqual(
      expect.objectContaining({
        attempts: 1
      })
    );
  });
});
