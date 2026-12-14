import { VisualImageGenerationError } from '@/services/agent-api';

export function isImageMembershipError(error: unknown): boolean {
  return error instanceof VisualImageGenerationError &&
    error.status === 403 &&
    error.errorDetails?.code === 'PAID_MEMBERSHIP_REQUIRED';
}
