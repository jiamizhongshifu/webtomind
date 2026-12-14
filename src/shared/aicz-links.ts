export type AiczTargetPath = '/' | '/claude' | '/guides';

export const AICZ_ORIGIN = 'https://aicz.vip';

export const AICZ_UTM_PARAMS = {
  utm_source: 'webtomind',
  utm_medium: 'referral',
  utm_campaign: 'ai_membership'
} as const;

export const AICZ_CLAUDE_URL =
  'https://aicz.vip/claude?utm_source=webtomind&utm_medium=referral&utm_campaign=ai_membership';

export const AICZ_GUIDES_URL =
  'https://aicz.vip/guides?utm_source=webtomind&utm_medium=referral&utm_campaign=ai_membership';

export function buildAiczUrl(
  targetPath: AiczTargetPath = '/',
  placement?: string
): string {
  if (targetPath === '/claude') return AICZ_CLAUDE_URL;
  if (targetPath === '/guides') return AICZ_GUIDES_URL;
  const destination = new URL('/', AICZ_ORIGIN);
  const params = new URLSearchParams(AICZ_UTM_PARAMS);
  if (placement) {
    params.set('utm_content', placement);
  }
  destination.search = params.toString();
  return destination.toString();
}

export interface AiczDeepLinkItem {
  targetPath: '/claude' | '/guides';
  href: string;
  label: {
    zh: string;
    en: string;
  };
  description: {
    zh: string;
    en: string;
  };
}

export const AICZ_DEEP_LINKS: readonly AiczDeepLinkItem[] = [
  {
    targetPath: '/claude',
    href: AICZ_CLAUDE_URL,
    label: {
      zh: 'Claude 会员代充',
      en: 'Claude membership top-ups'
    },
    description: {
      zh: '查看 AICZ 的 Claude Pro / Max 订阅与代充方案。',
      en: 'Explore Claude Pro and Max subscription top-ups on AICZ.'
    }
  },
  {
    targetPath: '/guides',
    href: AICZ_GUIDES_URL,
    label: {
      zh: 'AI 会员代充指南',
      en: 'AI top-up guides'
    },
    description: {
      zh: '了解 ChatGPT、Claude 与常见 AI 工具订阅开通和常见问题。',
      en: 'Read setup steps and FAQs for ChatGPT, Claude and AI memberships.'
    }
  }
] as const;
