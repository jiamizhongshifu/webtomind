import { TextTooltip } from '@/shared/ui/TooltipPrimitives';
import { ArrowUpRight } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import {
  AICZ_DEEP_LINKS,
  buildAiczUrl,
  type AiczTargetPath
} from '@/shared/aicz-links';
import { trackEvent, isAnalyticsCollectionAllowed } from '../lib/analytics';
import { recordClientConversionEvent } from '../lib/client-conversion-events';
import '../styles/ai-recharge-link.css';

type AiRechargeLinkProps = {
  placement:
    | 'top_nav'
    | 'home'
    | 'create_home'
    | 'prompt_library'
    | 'prompt_detail'
    | 'footer';
  locale: 'zh-CN' | 'en-US';
  variant?: 'inline' | 'banner';
  targetPath?: AiczTargetPath;
  className?: string;
};

function getInlineCopy(targetPath: AiczTargetPath, isZh: boolean) {
  if (targetPath === '/claude') {
    return {
      label: isZh ? 'Claude 代充' : 'Claude top-ups',
      tooltip: isZh
        ? '前往 AICZ 查看 Claude 会员代充（新窗口打开）'
        : 'Visit AICZ for Claude membership top-ups (opens in a new tab)'
    };
  }
  if (targetPath === '/guides') {
    return {
      label: isZh ? 'AI 代充指南' : 'AI top-up guides',
      tooltip: isZh
        ? '前往 AICZ 阅读 AI 会员代充指南（新窗口打开）'
        : 'Read AI membership top-up guides on AICZ (opens in a new tab)'
    };
  }
  return {
    label: isZh ? 'AI 代充' : 'AI top-ups',
    tooltip: isZh
      ? '前往 AICZ AI 会员代充（新窗口打开）'
      : 'Visit AICZ AI membership top-ups (opens in a new tab)'
  };
}

export function AiRechargeLink({
  placement,
  locale,
  variant = 'inline',
  targetPath = '/',
  className = ''
}: AiRechargeLinkProps) {
  const { pathname } = useLocation();
  const isZh = locale === 'zh-CN';
  const destination = buildAiczUrl(targetPath, placement);

  const trackOutboundClick = (href: string) => {
    trackEvent('ai_recharge_click', {
      placement,
      link_url: href,
      link_domain: 'aicz.vip',
      page_path: pathname,
      locale
    });
    if (isAnalyticsCollectionAllowed()) {
      void recordClientConversionEvent(null, {
        eventName: 'ai_recharge_click',
        entityType: 'outbound_link',
        entityId: 'aicz',
        ctaSource: placement,
        idempotencyKey: crypto.randomUUID(),
        metadata: {
          placement,
          path: pathname,
          locale,
          link_domain: 'aicz.vip'
        }
      });
    }
  };

  if (variant === 'banner') {
    return (
      <div
        className={`ai-recharge-link ai-recharge-link--banner ${className}`.trim()}
        data-recharge-placement={placement}
      >
        <a
          href={destination}
          target="_blank"
          rel="noopener noreferrer"
          className="ai-recharge-link__main"
          onClick={() => trackOutboundClick(destination)}
        >
          <span className="ai-recharge-link__copy">
            <strong>{isZh ? 'AI 会员代充' : 'AI membership top-ups'}</strong>
            <span>
              {isZh
                ? 'ChatGPT · Claude 会员与 Codex 额度，前往 AICZ 选择套餐'
                : 'ChatGPT, Claude plans & Codex credits — explore options at AICZ'}
            </span>
          </span>
        </a>
        <div className="ai-recharge-link__actions">
          {AICZ_DEEP_LINKS.map((item) => (
            <a
              key={item.targetPath}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="ai-recharge-link__subaction"
              onClick={() => trackOutboundClick(item.href)}
            >
              {isZh
                ? item.targetPath === '/claude'
                  ? 'Claude 套餐'
                  : '代充指南'
                : item.targetPath === '/claude'
                  ? 'Claude plans'
                  : 'Guides'}
            </a>
          ))}
          <a
            href={destination}
            target="_blank"
            rel="noopener noreferrer"
            className="ai-recharge-link__action"
            onClick={() => trackOutboundClick(destination)}
          >
            {isZh ? '查看套餐' : 'View plans'}
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  const inlineCopy = getInlineCopy(targetPath, isZh);

  return (
    <TextTooltip text={inlineCopy.tooltip}>
      <a
        href={destination}
        target="_blank"
        rel="noopener noreferrer"
        className={`ai-recharge-link ai-recharge-link--inline ${className}`.trim()}
        data-recharge-placement={placement}
        onClick={() => trackOutboundClick(destination)}
      >
        <span>{inlineCopy.label}</span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </TextTooltip>
  );
}
