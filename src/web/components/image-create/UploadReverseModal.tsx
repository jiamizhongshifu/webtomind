/**
 * 上传图片 → VLM 反推 → 多行确认入库弹窗。
 *
 * props-passthrough:uploadDraft 涉及多阶段上传流程(uploadStage)+ 动态行 +
 * 全选/全不选,与父级 userAssets / selection / activeSlot 强耦合,风险较高,
 * 故不下沉表单态。父级(ImageCreatePage)持有 draft + 行变更 + 保存逻辑,
 * 本组件只负责渲染 + 把交互回调上抛。
 */

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useUnsavedChanges } from '@/shared/ui/Dialog';
import {
  X,
  Check,
  ImageOff,
  Plus,
  RotateCcw,
  Trash2,
  Save,
  Loader2
} from 'lucide-react';
import type { ImagePromptSlot } from '../../data/image-prompt-core';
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
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from '@/shared/ui';
import { Field, FieldError, FieldLabel } from '@/shared/ui/radix/field';
import { ControlGlass } from '../create-workspace/ControlGlass';

export interface UploadDraftRow {
  key: string;
  selected: boolean;
  slot: ImagePromptSlot;
  title: string;
  subtitle: string;
  prompt: string;
  negativePrompt: string;
  tagsText: string;
}

interface SlotOption {
  id: ImagePromptSlot;
}

export interface UploadReverseModalProps {
  thumbnailUrl: string;
  sourcePrompt?: string;
  rows: UploadDraftRow[];
  /** uploadStage === 'saving',保存中禁用全部交互 */
  saving: boolean;
  error: string;
  slots: ReadonlyArray<SlotOption>;
  getSlotLabel: (slot: ImagePromptSlot) => string;
  onUpdateRow: (key: string, patch: Partial<UploadDraftRow>) => void;
  onRemoveRow: (key: string) => void;
  onRestoreRow?: (row: UploadDraftRow, index: number) => void;
  onAddRow: () => void;
  onCancel: () => void;
  onSave: () => void;
}

export function UploadReverseModal({
  thumbnailUrl,
  sourcePrompt,
  rows,
  saving,
  error,
  slots,
  getSlotLabel,
  onUpdateRow,
  onRemoveRow,
  onRestoreRow,
  onAddRow,
  onCancel,
  onSave
}: UploadReverseModalProps) {
  const { t } = useTranslation('imageCreate');
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [removedSnapshot, setRemovedSnapshot] = useState<{
    row: UploadDraftRow;
    index: number;
  } | null>(null);
  const selectedCount = rows.filter((row) => row.selected).length;
  const allSelected = rows.length > 0 && selectedCount === rows.length;
  const initialRowsRef = useRef(rows.map((row) => ({ ...row })));
  const dirty = useMemo(
    () => JSON.stringify(rows) !== JSON.stringify(initialRowsRef.current),
    [rows]
  );
  const { requestClose, discardConfirmation } = useUnsavedChanges(
    dirty,
    onCancel,
    saving
  );

  const handleToggleAll = () => {
    if (saving || rows.length === 0) return;
    const nextSelected = !allSelected;
    rows.forEach((row) => {
      if (row.selected !== nextSelected) {
        onUpdateRow(row.key, { selected: nextSelected });
      }
    });
  };

  const handleRemoveRow = (row: UploadDraftRow, index: number) => {
    if (saving) return;
    if (onRestoreRow) {
      setRemovedSnapshot({ row: { ...row }, index });
    }
    onRemoveRow(row.key);
  };

  const handleUndoRemove = () => {
    if (saving || !removedSnapshot || !onRestoreRow) return;
    onRestoreRow(removedSnapshot.row, removedSnapshot.index);
    setRemovedSnapshot(null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || saving || selectedCount === 0) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onSave();
    }
  };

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
        className="creator-upload-modal !h-dvh !max-h-dvh max-sm:!w-screen"
        onEscapeKeyDown={(event) => {
          if (saving) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <DialogHeader className="creator-upload-dialog-header">
          <DialogTitle>{t('upload.confirmTitle')}</DialogTitle>
        </DialogHeader>
        <div
          className="creator-upload-dialog-body"
          onKeyDown={handleKeyDown}
        >
          <div className="creator-preview-body creator-upload-body">
            <div className="creator-preview-image">
              {thumbnailUrl && !thumbnailFailed ? (
                <img
                  src={thumbnailUrl}
                  alt=""
                  onError={() => setThumbnailFailed(true)}
                />
              ) : thumbnailUrl && thumbnailFailed ? (
                <div className="creator-preview-image-empty creator-edit-thumb-fallback">
                  <ImageOff size={22} aria-hidden="true" />
                  <span>
                    {t('mine.thumbnailLoadFailed', {
                      defaultValue: '预览图加载失败'
                    })}
                  </span>
                </div>
              ) : (
                <div className="creator-upload-source-prompt">
                  <span>{t('upload.sourcePromptTitle')}</span>
                  <p>{sourcePrompt || t('upload.sourcePromptEmpty')}</p>
                </div>
              )}
            </div>
            <div className="creator-preview-side creator-upload-form">
              <div className="creator-upload-summary">
                <p className="creator-upload-hint">
                  {t('upload.batchSubtitle', { count: rows.length })}
                </p>
                {rows.length > 1 ? (
                  <div className="creator-upload-batch-controls">
                    <span className="creator-upload-field-count">
                      {selectedCount} / {rows.length}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={handleToggleAll}
                    >
                      {allSelected
                        ? t('upload.skipAll', { defaultValue: '全部跳过' })
                        : t('upload.selectAll', { defaultValue: '全部保存' })}
                    </Button>
                  </div>
                ) : null}
              </div>
              {removedSnapshot && onRestoreRow ? (
                <div className="creator-inline-undo-bar" role="status">
                  <span>
                    {t('upload.rowRemovedNotice', {
                      title:
                        removedSnapshot.row.title ||
                        getSlotLabel(removedSnapshot.row.slot),
                      defaultValue: `已移除「${removedSnapshot.row.title || getSlotLabel(removedSnapshot.row.slot)}」`
                    })}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={handleUndoRemove}
                  >
                    <RotateCcw data-icon="inline-start" />
                    {t('upload.undoRemove', { defaultValue: '撤销移除' })}
                  </Button>
                </div>
              ) : null}
              <FieldError className="creator-error">{error}</FieldError>

              <div className="creator-upload-rows">
                {rows.length === 0 ? (
                  <div className="creator-library-empty">
                    {t('upload.noRowsHint', {
                      defaultValue: '当前没有可入库的素材条目，可点击下方按钮新增一条。'
                    })}
                  </div>
                ) : null}
                {rows.map((row, idx) => (
                  <div
                    key={row.key}
                    className={`creator-upload-row ${
                      row.selected ? 'selected' : 'disabled'
                    }`}
                  >
                    <div className="creator-upload-row-head">
                      {/*
                          原小 checkbox + 数字编号易被忽略,改成视觉显眼的"保存/不保存"
                          切换按钮:选中=绿色实心,未选=灰描边。整张 row 在未选时降透明度
                          (.creator-upload-row.disabled),让用户一眼看清哪条会入库。
                        */}
                      <Button
                        type="button"
                        variant={row.selected ? 'primary' : 'outline'}
                        size="sm"
                        className={`creator-upload-row-save-toggle ${
                          row.selected ? 'is-on' : 'is-off'
                        }`}
                        aria-pressed={row.selected}
                        onClick={() =>
                          onUpdateRow(row.key, { selected: !row.selected })
                        }
                        disabled={saving}
                        title={`#${idx + 1}`}
                      >
                        {row.selected ? (
                          <>
                            <Check data-icon="inline-start" />
                            <span>{t('upload.saveThis')}</span>
                          </>
                        ) : (
                          <>
                            <X data-icon="inline-start" />
                            <span>{t('upload.skipThis')}</span>
                          </>
                        )}
                      </Button>
                      <SelectRoot
                        value={row.slot}
                        onValueChange={(value) =>
                          onUpdateRow(row.key, {
                            slot: value as ImagePromptSlot
                          })
                        }
                        disabled={saving}
                      >
                        <SelectTrigger className="creator-upload-row-slot">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {slots.map((slot) => (
                              <SelectItem key={slot.id} value={slot.id}>
                                {getSlotLabel(slot.id)}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </SelectRoot>
                      <Input
                        className="creator-upload-row-title"
                        placeholder={t('upload.fieldTitle') as string}
                        value={row.title}
                        onChange={(event) =>
                          onUpdateRow(row.key, { title: event.target.value })
                        }
                        disabled={saving}
                      />
                      <Input
                        className="creator-upload-row-subtitle"
                        placeholder={t('upload.fieldSubtitle') as string}
                        value={row.subtitle}
                        onChange={(event) =>
                          onUpdateRow(row.key, {
                            subtitle: event.target.value
                          })
                        }
                        disabled={saving}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="creator-upload-row-remove"
                        aria-label={t('upload.removeRow') as string}
                        onClick={() => handleRemoveRow(row, idx)}
                        disabled={saving}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <div className="creator-upload-row-body">
                      <Field className="creator-upload-field">
                        <FieldLabel
                          className="creator-upload-field-label"
                          htmlFor={`${row.key}-prompt`}
                        >
                          {t('upload.fieldPrompt')}
                        </FieldLabel>
                        <Textarea
                          id={`${row.key}-prompt`}
                          rows={3}
                          value={row.prompt}
                          onChange={(event) =>
                            onUpdateRow(row.key, {
                              prompt: event.target.value
                            })
                          }
                          disabled={saving}
                        />
                      </Field>
                      <Field className="creator-upload-field">
                        <FieldLabel
                          className="creator-upload-field-label"
                          htmlFor={`${row.key}-negative-prompt`}
                        >
                          {t('upload.fieldNegative')}
                        </FieldLabel>
                        <Textarea
                          id={`${row.key}-negative-prompt`}
                          rows={2}
                          value={row.negativePrompt}
                          onChange={(event) =>
                            onUpdateRow(row.key, {
                              negativePrompt: event.target.value
                            })
                          }
                          disabled={saving}
                        />
                      </Field>
                      <Field className="creator-upload-field">
                        <FieldLabel
                          className="creator-upload-field-label"
                          htmlFor={`${row.key}-tags`}
                        >
                          {t('upload.fieldTags')}
                        </FieldLabel>
                        <Input
                          id={`${row.key}-tags`}
                          value={row.tagsText}
                          onChange={(event) =>
                            onUpdateRow(row.key, {
                              tagsText: event.target.value
                            })
                          }
                          disabled={saving}
                        />
                      </Field>
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  className="creator-upload-add-row"
                  onClick={onAddRow}
                  disabled={saving}
                >
                  <Plus data-icon="inline-start" />
                  <span>{t('upload.addRow')}</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
        <DialogFooter className="creator-upload-dialog-footer">
          <div className="creator-upload-actions">
            <Button
              type="button"
              variant="outline"
              className="creator-upload-cancel"
              onClick={requestClose}
              disabled={saving}
            >
              {t('upload.cancel')}
            </Button>
            <Button
              className="creator-preview-reedit studio-action"
              size="sm"
              underlay={<ControlGlass />}
              onClick={onSave}
              disabled={saving || selectedCount === 0}
            >
              {saving ? (
                <Loader2
                  className="creator-spin-icon"
                  data-icon="inline-start"
                />
              ) : (
                <Save data-icon="inline-start" />
              )}
              {saving
                ? t('upload.saving', { defaultValue: '保存中…' })
                : t('upload.saveBatch', { count: selectedCount })}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
      </DialogRoot>
      {discardConfirmation}
    </>
  );
}
