/**
 * 个人素材编辑弹窗。
 *
 * 表单态完全自持:组件内部从 initialAsset 初始化草稿 + saving + error。
 * 父级只负责:提供要编辑的原始素材(initialAsset)、实际保存(onSave)、关闭(onClose)。
 * 用 key={asset.id} 保证切换素材时重新挂载、重置表单。
 */

import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff, Save, Loader2 } from 'lucide-react';
import { useUnsavedChanges } from '@/shared/ui/Dialog';
import type {
  ImagePromptAsset,
  ImagePromptSlot
} from '../../data/image-prompt-core';
import type { UserPromptAssetSaveInput } from '@/services/agent-api';
import {
  Button,
  DialogRoot,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SelectRoot,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from '@/shared/ui';
import { Field, FieldError, FieldLabel } from '@/shared/ui/radix/field';
import { ControlGlass } from '../create-workspace/ControlGlass';

const MAX_ASSET_TAGS = 6;

interface SlotOption {
  id: ImagePromptSlot;
}

export interface AssetEditModalProps {
  initialAsset: ImagePromptAsset;
  slots: ReadonlyArray<SlotOption>;
  getSlotLabel: (slot: ImagePromptSlot) => string;
  onClose: () => void;
  /** 父级负责持久化 + 刷新列表;成功 resolve,失败 throw */
  onSave: (payload: UserPromptAssetSaveInput) => Promise<void>;
}

function parseAssetTags(value: string): string[] {
  return value
    .split(/[,，;；\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function AssetEditModal({
  initialAsset,
  slots,
  getSlotLabel,
  onClose,
  onSave
}: AssetEditModalProps) {
  const { t } = useTranslation('imageCreate');
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [draft, setDraft] = useState(() => ({
    id: initialAsset.id,
    slot: initialAsset.slot,
    title: initialAsset.title || '',
    subtitle: initialAsset.subtitle || '',
    prompt: initialAsset.prompt || initialAsset.promptZh || '',
    promptZh: '',
    negativePrompt:
      initialAsset.negativePrompt || initialAsset.negativePromptZh || '',
    negativePromptZh: '',
    tagsText: (initialAsset.tags || []).join(', '),
    thumbnailUrl: initialAsset.thumbnailUrl || ''
  }));
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parsedTags = parseAssetTags(draft.tagsText);
  const tagOverflowCount = Math.max(0, parsedTags.length - MAX_ASSET_TAGS);

  const baseline = {
    slot: initialAsset.slot,
    title: initialAsset.title || '',
    subtitle: initialAsset.subtitle || '',
    prompt: initialAsset.prompt || initialAsset.promptZh || '',
    negativePrompt:
      initialAsset.negativePrompt || initialAsset.negativePromptZh || '',
    tagsText: (initialAsset.tags || []).join(', ')
  };
  const dirty =
    draft.slot !== baseline.slot ||
    draft.title !== baseline.title ||
    draft.subtitle !== baseline.subtitle ||
    draft.prompt !== baseline.prompt ||
    draft.negativePrompt !== baseline.negativePrompt ||
    draft.tagsText !== baseline.tagsText;
  const { requestClose, discardConfirmation } = useUnsavedChanges(
    dirty,
    onClose,
    saving
  );

  const handleClose = () => {
    if (saving) return;
    requestClose();
  };

  const handleSave = async () => {
    if (saving) return;
    const prompt = draft.prompt.trim();
    if (!prompt) {
      setError(t('upload.promptRequired') as string);
      promptInputRef.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      const tags = parsedTags.slice(0, MAX_ASSET_TAGS);
      await onSave({
        id: draft.id, // 带 id 走 upsert,更新现有行
        slot: draft.slot,
        title: draft.title.trim() || (t('upload.untitled') as string),
        subtitle: draft.subtitle.trim(),
        prompt,
        promptZh: null,
        negativePrompt: draft.negativePrompt.trim() || null,
        negativePromptZh: null,
        tags,
        thumbnailUrl: draft.thumbnailUrl
      });
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : (t('upload.saveFailed') as string)
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || saving) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSave();
    }
  };

  const title = t('mine.editTitle') as string;

  return (
    <>
      <DialogRoot
        open
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
      <DialogContent
        placement="right"
        className="creator-edit-modal !h-dvh !max-h-dvh max-sm:!w-screen"
        onEscapeKeyDown={(event) => {
          if (saving) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <DialogHeader className="creator-edit-dialog-header">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div
          className="creator-edit-dialog-body"
          onKeyDown={handleFormKeyDown}
        >
          <div className="creator-preview-body creator-edit-body">
            <div className="creator-preview-image">
              {draft.thumbnailUrl && !thumbnailFailed ? (
                <img
                  src={draft.thumbnailUrl}
                  alt={draft.title || title}
                  onError={() => setThumbnailFailed(true)}
                />
              ) : (
                <div className="creator-preview-image-empty creator-edit-thumb-fallback">
                  <ImageOff size={22} aria-hidden="true" />
                  <span>
                    {draft.thumbnailUrl
                      ? t('mine.thumbnailLoadFailed', {
                          defaultValue: '预览图加载失败'
                        })
                      : t('mine.noThumbnail', { defaultValue: '暂无预览图' })}
                  </span>
                </div>
              )}
            </div>
            <div className="creator-preview-side creator-upload-form">
              <FieldError className="creator-error">{error}</FieldError>
              <div className="creator-edit-form">
                <div className="creator-upload-row-head">
                  <Field className="creator-upload-field">
                    <FieldLabel
                      className="creator-upload-field-label"
                      htmlFor="asset-edit-slot"
                    >
                      {t('upload.fieldSlot')}
                    </FieldLabel>
                    <SelectRoot
                      value={draft.slot}
                      onValueChange={(value) =>
                        setDraft((prev) => ({
                          ...prev,
                          slot: value as ImagePromptSlot
                        }))
                      }
                      disabled={saving}
                    >
                      <SelectTrigger
                        id="asset-edit-slot"
                        className="creator-upload-row-slot"
                        aria-label={t('upload.fieldSlot') as string}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {slots.map((slot) => (
                          <SelectItem key={slot.id} value={slot.id}>
                            {getSlotLabel(slot.id)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </SelectRoot>
                  </Field>
                  <Field className="creator-upload-field">
                    <FieldLabel
                      className="creator-upload-field-label"
                      htmlFor="asset-edit-title"
                    >
                      {t('upload.fieldTitle')}
                    </FieldLabel>
                    <Input
                      id="asset-edit-title"
                      className="creator-upload-row-title"
                      placeholder={t('upload.fieldTitle') as string}
                      value={draft.title}
                      onChange={(event) =>
                        setDraft((prev) => ({
                          ...prev,
                          title: event.target.value
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field className="creator-upload-field">
                    <FieldLabel
                      className="creator-upload-field-label"
                      htmlFor="asset-edit-subtitle"
                    >
                      {t('upload.fieldSubtitle')}
                    </FieldLabel>
                    <Input
                      id="asset-edit-subtitle"
                      className="creator-upload-row-subtitle"
                      placeholder={t('upload.fieldSubtitle') as string}
                      value={draft.subtitle}
                      onChange={(event) =>
                        setDraft((prev) => ({
                          ...prev,
                          subtitle: event.target.value
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                </div>
                <Field
                  className="creator-upload-field"
                  data-invalid={Boolean(error)}
                >
                  <FieldLabel
                    className="creator-upload-field-label"
                    htmlFor="asset-edit-prompt"
                  >
                    {t('upload.fieldPrompt')}
                  </FieldLabel>
                  <Textarea
                    ref={promptInputRef}
                    id="asset-edit-prompt"
                    rows={3}
                    value={draft.prompt}
                    onChange={(event) => {
                      const nextPrompt = event.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        prompt: nextPrompt
                      }));
                      if (error && nextPrompt.trim()) setError('');
                    }}
                    disabled={saving}
                    aria-invalid={Boolean(error)}
                  />
                </Field>
                <Field className="creator-upload-field">
                  <FieldLabel
                    className="creator-upload-field-label"
                    htmlFor="asset-edit-negative-prompt"
                  >
                    {t('upload.fieldNegative')}
                  </FieldLabel>
                  <Textarea
                    id="asset-edit-negative-prompt"
                    rows={2}
                    value={draft.negativePrompt}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        negativePrompt: event.target.value
                      }))
                    }
                    disabled={saving}
                  />
                </Field>
                <Field className="creator-upload-field">
                  <div className="creator-upload-field-head">
                    <FieldLabel
                      className="creator-upload-field-label"
                      htmlFor="asset-edit-tags"
                    >
                      {t('upload.fieldTags')}
                    </FieldLabel>
                    <span
                      className="creator-upload-field-count"
                      data-overflow={tagOverflowCount > 0 || undefined}
                    >
                      {parsedTags.length} / {MAX_ASSET_TAGS}
                    </span>
                  </div>
                  <Input
                    id="asset-edit-tags"
                    value={draft.tagsText}
                    placeholder={t('mine.editTagsPlaceholder') as string}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        tagsText: event.target.value
                      }))
                    }
                    disabled={saving}
                  />
                  {tagOverflowCount > 0 ? (
                    <p className="creator-upload-field-hint" role="status">
                      {t('mine.editTagsLimitHint', {
                        count: MAX_ASSET_TAGS,
                        defaultValue: `最多保留前 ${MAX_ASSET_TAGS} 个标签`
                      })}
                    </p>
                  ) : null}
                </Field>
              </div>
            </div>
          </div>
        </div>
        <DialogFooter className="creator-edit-dialog-footer">
          <div className="creator-upload-actions">
            <Button
              type="button"
              variant="outline"
              className="creator-upload-cancel"
              onClick={handleClose}
              disabled={saving}
            >
              {t('upload.cancel')}
            </Button>
            <Button
              type="button"
              className="creator-upload-save studio-action"
              underlay={<ControlGlass />}
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? (
                <Loader2 size={16} className="creator-spin-icon" />
              ) : (
                <Save size={16} />
              )}
              {saving
                ? t('upload.saving', { defaultValue: '保存中…' })
                : t('mine.editSave')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
      </DialogRoot>
      {discardConfirmation}
    </>
  );
}
