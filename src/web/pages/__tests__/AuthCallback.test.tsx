import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthCallback } from '../AuthCallback';

const authState = vi.hoisted(() => ({
  isAuthenticated: false,
  isLoading: true,
  session: null
}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => authState
}));

vi.mock('../../lib/analytics', () => ({
  getAuthRedirectContext: () => 'none',
  trackEvent: vi.fn()
}));

describe('AuthCallback', () => {
  beforeEach(() => {
    authState.isAuthenticated = false;
    authState.isLoading = true;
    authState.session = null;
    document.head.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  it('displays OAuth state errors, strips error query params from address bar, sets noindex, and redirects to localized login', async () => {
    vi.useFakeTimers();
    const query =
      'error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired&_wtm_recovery=1770000000000';
    window.history.replaceState(null, '', `/zh-CN/auth/callback?${query}`);

    render(
      <MemoryRouter initialEntries={[`/zh-CN/auth/callback?${query}`]}>
        <Routes>
          <Route path="/zh-CN/auth/callback" element={<AuthCallback />} />
          <Route path="/zh-CN/login" element={<div>zh-login-page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByText('OAuth error: OAuth state has expired')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Error code: bad_oauth_state (invalid_request)')
    ).toBeInTheDocument();

    expect(window.location.pathname).toBe('/zh-CN/auth/callback');
    expect(window.location.search).toBe('');

    expect(
      document.head.querySelector('meta[name="robots"]')?.getAttribute('content')
    ).toBe('noindex,nofollow');
    expect(
      document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')
    ).toBe('https://webtomind.com/auth/callback');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(screen.getByText('zh-login-page')).toBeInTheDocument();
  });
});
