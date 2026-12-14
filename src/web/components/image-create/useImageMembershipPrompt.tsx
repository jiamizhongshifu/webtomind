import { isImageMembershipError } from './imageMembershipError';
import { useCallback, useState } from 'react';
import { useRouteLocale } from '../../lib/route-locale';
import { DeepFeaturePaywallModal } from './DeepFeaturePaywallModal';

export function useImageMembershipPrompt() {
  const { isZh } = useRouteLocale();
  const [open, setOpen] = useState(false);
  const handleMembershipError = useCallback((error: unknown) => {
    if (!isImageMembershipError(error)) return false;
    setOpen(true);
    return true;
  }, []);

  return {
    handleMembershipError,
    membershipPrompt: open && (
      <DeepFeaturePaywallModal
        open
        isAuthenticated
        kind="workflow"
        source="image_generation"
        localePrefix={isZh ? '/zh-CN' : '/en-US'}
        onClose={() => setOpen(false)}
      />
    )
  };
}
