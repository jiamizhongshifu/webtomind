import type { KeyboardEvent } from 'react';

export function submitPromptOnEnter(
  event: KeyboardEvent<HTMLTextAreaElement>,
  submit: () => void
) {
  if (
    event.key !== 'Enter' ||
    event.shiftKey ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing
  )
    return;
  event.preventDefault();
  if (!event.repeat) submit();
}
