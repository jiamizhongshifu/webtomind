import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocaleGuard } from '../LocaleGuard';

function LocationEcho({ label }: { label: string }) {
  const location = useLocation();
  return (
    <div>
      {label}:{location.pathname}
      {location.search}
    </div>
  );
}

const localeState = vi.hoisted(() => ({ locale: 'en-US' }));

vi.mock('@/i18n/config', () => ({
  getInitialLanguageSync: () => localeState.locale
}));

function Harness({ initialPath }: { initialPath: string }) {
  return (
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route
          path="*"
          element={
            <LocaleGuard>
              <div>guarded-page</div>
            </LocaleGuard>
          }
        />
        <Route path="/en-US/overview" element={<div>en-overview</div>} />
        <Route path="/zh-CN/overview" element={<div>zh-overview</div>} />
        <Route
          path="/en-US/create/image"
          element={<div>en-create-image</div>}
        />
        <Route
          path="/zh-CN/create/image"
          element={<div>zh-create-image</div>}
        />
        <Route
          path="/en-US/create/prompts"
          element={<div>en-create-prompts</div>}
        />
        <Route path="/en-US/prompts" element={<div>en-prompts</div>} />
        <Route path="/en-US/pricing" element={<div>en-pricing</div>} />
        <Route path="/zh-CN/pricing" element={<div>zh-pricing</div>} />
        <Route
          path="/zh-CN/auth/callback"
          element={<LocationEcho label="zh-auth-callback" />}
        />
        <Route
          path="/en-US/auth/callback"
          element={<LocationEcho label="en-auth-callback" />}
        />
        <Route
          path="/en-US/prompts-echo"
          element={<LocationEcho label="en-prompts-echo" />}
        />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  localeState.locale = 'en-US';
});

describe('LocaleGuard', () => {
  it('英文用户访问无前缀路径时重定向到 /en-US', async () => {
    render(<Harness initialPath="/create/image?newSession=1" />);
    expect(await screen.findByText('en-create-image')).toBeInTheDocument();
    expect(screen.queryByText('guarded-page')).not.toBeInTheDocument();
  });

  it('中文用户访问无前缀路径时重定向到 /zh-CN', async () => {
    localeState.locale = 'zh-CN';
    render(<Harness initialPath="/create/image" />);
    expect(await screen.findByText('zh-create-image')).toBeInTheDocument();
  });

  it('根路径重定向到本地化 overview', async () => {
    render(<Harness initialPath="/" />);
    expect(await screen.findByText('en-overview')).toBeInTheDocument();
  });

  it('/prompts 重定向到本地化 Prompt 库', async () => {
    render(<Harness initialPath="/prompts" />);
    expect(await screen.findByText('en-prompts')).toBeInTheDocument();
  });

  it('旧工作区路径重定向到本地化定价页', async () => {
    render(<Harness initialPath="/workspace" />);
    expect(await screen.findByText('en-pricing')).toBeInTheDocument();
  });

  it('已有语言前缀的路径保持原样', async () => {
    render(<Harness initialPath="/zh-CN/overview" />);
    expect(await screen.findByText('zh-overview')).toBeInTheDocument();
  });

  it('没有本地化变体的路径保持原样（公开分享、工作区、SEO 别名）', async () => {
    const { unmount } = render(<Harness initialPath="/s/abc123" />);
    expect(await screen.findByText('guarded-page')).toBeInTheDocument();
    unmount();

    const second = render(<Harness initialPath="/boards" />);
    expect(await second.findByText('guarded-page')).toBeInTheDocument();
  });

  it('将携带 OAuth 错误参数的根路径和公开页面导向对应语言的 auth/callback', async () => {
    const query =
      'error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired';
    localeState.locale = 'zh-CN';

    const renderWrapped = (initialPath: string) =>
      render(
        <MemoryRouter initialEntries={[initialPath]}>
          <LocaleGuard>
            <Routes>
              <Route
                path="/zh-CN/auth/callback"
                element={<LocationEcho label="zh-auth-callback" />}
              />
              <Route
                path="/en-US/auth/callback"
                element={<LocationEcho label="en-auth-callback" />}
              />
              <Route path="/zh-CN/prompts" element={<div>zh-prompts</div>} />
              <Route path="/en-US/prompts" element={<div>en-prompts</div>} />
              <Route path="*" element={<div>guarded-page</div>} />
            </Routes>
          </LocaleGuard>
        </MemoryRouter>
      );

    const first = renderWrapped(`/?${query}`);
    expect(
      await first.findByText(
        `zh-auth-callback:/zh-CN/auth/callback?${query}`
      )
    ).toBeInTheDocument();
    first.unmount();

    const second = renderWrapped(`/zh-CN/prompts?${query}`);
    expect(
      await second.findByText(
        `zh-auth-callback:/zh-CN/auth/callback?${query}`
      )
    ).toBeInTheDocument();
    second.unmount();

    const third = renderWrapped(`/en-US/prompts?${query}`);
    expect(
      await third.findByText(
        `en-auth-callback:/en-US/auth/callback?${query}`
      )
    ).toBeInTheDocument();
  });

  it('在 LocaleGuard 重定向时剔除 _wtm_recovery 参数', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/prompts?_wtm_recovery=1770000000000&utm_source=google'
        ]}
      >
        <Routes>
          <Route
            path="*"
            element={
              <LocaleGuard>
                <div>guarded-page</div>
              </LocaleGuard>
            }
          />
          <Route
            path="/en-US/prompts"
            element={<LocationEcho label="en-prompts" />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(
      await screen.findByText('en-prompts:/en-US/prompts?utm_source=google')
    ).toBeInTheDocument();
  });
});
