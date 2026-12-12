import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useUnsavedChanges } from '@/shared/ui/Dialog';
import {
  ClipboardPaste,
  Loader2,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';
import { Button, Textarea } from '@/shared/ui';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/shared/ui/radix/dialog';
import { Field, FieldError, FieldLabel } from '@/shared/ui/radix/field';
import { ControlGlass } from '../create-workspace/ControlGlass';

export interface PromptImportModalProps {
  value: string;
  analyzing: boolean;
  error: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}

export function PromptImportModal({
  value,
  analyzing,
  error,
  onChange,
  onCancel,
  onSubmit
}: PromptImportModalProps) {
  const { t } = useTranslation('imageCreate');
  const initialValueRef = useRef(value);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [clearedSnapshot, setClearedSnapshot] = useState<string | null>(null);
  const dirty = value !== initialValueRef.current;
  const trimmedLength = value.trim().length;
  const { requestClose, discardConfirmation } = useUnsavedChanges(
    dirty,
    onCancel,
    analyzing
  );

  const handleChange = (nextValue: string) => {
    if (clearedSnapshot !== null && nextValue.length > 0) {
      setClearedSnapshot(null);
    }
    onChange(nextValue);
  };

  const handleClear = () => {
    if (analyzing || !value) return;
    setClearedSnapshot(value);
    onChange('');
    textareaRef.current?.focus();
  };

  const handleUndoClear = () => {
    if (analyzing || clearedSnapshot === null) return;
    onChange(clearedSnapshot);
    setClearedSnapshot(null);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || analyzing) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
    }
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DialogContent
          className="creator-preview creator-prompt-import-modal"
          onEscapeKeyDown={(event) => {
            if (analyzing) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (analyzing) event.preventDefault();
          }}
        >
          <DialogHeader className="creator-preview-head">
            <DialogTitle>{t('upload.promptImportTitle')}</DialogTitle>
          </DialogHeader>
          <div className="creator-prompt-import-body">
            <div className="creator-prompt-import-hint">
              <ClipboardPaste size={18} aria-hidden="true" />
              <p>{t('upload.promptImportHint')}</p>
            </div>
            {clearedSnapshot !== null ? (
              <div className="creator-inline-undo-bar" role="status">
                <span>
                  {t('upload.promptImportCleared', {
                    defaultValue: '已清空输入的提示词'
                  })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={analyzing}
                  onClick={handleUndoClear}
                >
                  <RotateCcw data-icon="inline-start" />
                  {t('upload.undoClear', { defaultValue: '撤销清空' })}
                </Button>
              </div>
            ) : null}
            <Field data-invalid={Boolean(error)}>
              <div className="creator-upload-field-head">
                <FieldLabel
                  className="creator-upload-field-label"
                  htmlFor="prompt-import-textarea"
                >
                  {t('upload.fieldPrompt', { defaultValue: '提示词内容' })}
                </FieldLabel>
                <div className="creator-prompt-import-meta">
                  <span className="creator-upload-field-count">
                    {t('upload.promptImportCharCount', {
                      count: trimmedLength,
                      defaultValue: `${trimmedLength} 字`
                    })}
                  </span>
                  {value && !analyzing ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="creator-prompt-import-clear"
                      onClick={handleClear}
                    >
                      <X data-icon="inline-start" />
                      {t('upload.clearInput', { defaultValue: '清空' })}
                    </Button>
                  ) : null}
                </div>
              </div>
              <Textarea
                ref={textareaRef}
                id="prompt-import-textarea"
                value={value}
                placeholder={t('upload.promptImportPlaceholder') as string}
                onChange={(event) => handleChange(event.target.value)}
                onKeyDown={handleKeyDown}
                disabled={analyzing}
                aria-invalid={Boolean(error)}
              />
              <FieldError>{error}</FieldError>
            </Field>
            <DialogFooter className="creator-preview-actions creator-upload-actions">
              <Button
                type="button"
                variant="outline"
                className="creator-upload-cancel"
                onClick={requestClose}
                disabled={analyzing}
              >
                {t('upload.cancel')}
              </Button>
              <Button
                className="creator-preview-reedit studio-action"
                size="sm"
                underlay={<ControlGlass />}
                onClick={onSubmit}
                disabled={analyzing}
                leadingIcon={
                  analyzing ? (
                    <Loader2 className="creator-spin-icon" />
                  ) : (
                    <Sparkles />
                  )
                }
              >
                {analyzing
                  ? t('upload.promptImportAnalyzing')
                  : t('upload.promptImportSubmit')}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
      {discardConfirmation}
    </>
  );
}
