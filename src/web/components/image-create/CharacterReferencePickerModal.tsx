import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Check,
  Heart,
  ImageIcon,
  Loader2,
  LogIn,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  UserRound,
  X
} from 'lucide-react';
import {
  listImageCharacters,
  uploadImageReference
} from '@/services/agent-api';
import type { ImageCharacterCard } from '@/shared/image-reference-types';
import {
  MAX_CHARACTER_REFERENCE_GROUPS,
  MAX_IMAGE_REFERENCE_IDS
} from '@/shared/image-reference-types';
import { Button as SharedButton } from '@/shared/ui';
import { Button } from '@/shared/ui/radix/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle
} from '@/shared/ui/radix/dialog';
import { Input } from '@/shared/ui/radix/input';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/radix/tabs';
import { cn } from '@/lib/utils';
import { ControlGlass } from '../create-workspace/ControlGlass';
import { StaggeredImageGrid } from './StaggeredImageGrid';
import {
  OFFICIAL_CHARACTER_PRESETS,
  getOfficialCharacterId,
  LIKED_OFFICIAL_CHARACTER_STORAGE_KEY,
  readLikedOfficialCharacterIds,
  type OfficialCharacterPreset
} from '@/web/data/official-character-presets';
import { imageUrlToReferencePayload } from './referenceFileUtils';

const OFFICIAL_CHARACTER_REFERENCE_STORAGE_KEY =
  'webtomind:image-create-official-character-reference-map';

export interface CharacterReferencePickerModalProps {
  isAuthenticated: boolean;
  selectedCharacterIds: string[];
  onSelectedCharacterIdsChange: (ids: string[]) => void;
  onSelectedCharactersChange: (characters: ImageCharacterCard[]) => void;
  onSelectedReferenceIdsChange: (ids: string[]) => void;
  onRequireLogin: () => void;
  setError: (message: string) => void;
  setStatusText: (message: string) => void;
  onClose: () => void;
}

type CharacterPickerTab = 'discover' | 'mine' | 'liked';

function readOfficialReferenceMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(OFFICIAL_CHARACTER_REFERENCE_STORAGE_KEY) ||
        '{}'
    );
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function writeOfficialReferenceMap(map: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      OFFICIAL_CHARACTER_REFERENCE_STORAGE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // Mapping only avoids duplicate official reference imports.
  }
}

function uniqueIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function getSelectedCharacters(
  characters: ImageCharacterCard[],
  selectedIds: string[]
): ImageCharacterCard[] {
  return selectedIds
    .map((id) => characters.find((character) => character.id === id))
    .filter((item): item is ImageCharacterCard => Boolean(item));
}

function officialPresetToCharacter(
  preset: OfficialCharacterPreset,
  referenceId: string
): ImageCharacterCard {
  return {
    id: getOfficialCharacterId(preset.id),
    name: preset.name,
    description: preset.description,
    lockedTraits: ['official-preset', preset.style],
    referenceImageIds: [referenceId],
    references: [
      {
        id: referenceId,
        role: 'character',
        label: preset.name,
        thumbnailUrl: preset.imageUrl
      }
    ]
  };
}

export function CharacterReferencePickerModal({
  isAuthenticated,
  selectedCharacterIds,
  onSelectedCharacterIdsChange,
  onSelectedCharactersChange,
  onSelectedReferenceIdsChange,
  onRequireLogin,
  setError,
  setStatusText,
  onClose
}: CharacterReferencePickerModalProps) {
  const { t } = useTranslation('imageCreate');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<CharacterPickerTab>('discover');
  const [characters, setCharacters] = useState<ImageCharacterCard[]>([]);
  const [officialCharacters, setOfficialCharacters] = useState<
    ImageCharacterCard[]
  >([]);
  const [likedOfficialIds, setLikedOfficialIds] = useState<string[]>(() =>
    readLikedOfficialCharacterIds()
  );
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadNonce, setLoadNonce] = useState(0);
  const [inlineNotice, setInlineNotice] = useState('');
  const [clearedSelection, setClearedSelection] = useState<string[] | null>(
    null
  );
  const [query, setQuery] = useState('');
  const [materializingId, setMaterializingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setCharacters([]);
      setLoadError('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    listImageCharacters()
      .then((items) => {
        if (!cancelled) setCharacters(items);
      })
      .catch((error) => {
        if (!cancelled) {
          const message =
            error instanceof Error ? error.message : '角色卡加载失败';
          setLoadError(message);
          setError(message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, loadNonce, setError]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LIKED_OFFICIAL_CHARACTER_STORAGE_KEY) {
        setLikedOfficialIds(readLikedOfficialCharacterIds());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    const savedMap = readOfficialReferenceMap();
    const selectedOfficialCharacters = selectedCharacterIds
      .map((id) => {
        if (!id.startsWith('official:')) return null;
        const presetId = id.slice('official:'.length);
        const preset = OFFICIAL_CHARACTER_PRESETS.find(
          (item) => item.id === presetId
        );
        const referenceId = savedMap[presetId];
        return preset && referenceId
          ? officialPresetToCharacter(preset, referenceId)
          : null;
      })
      .filter((item): item is ImageCharacterCard => Boolean(item));
    if (selectedOfficialCharacters.length > 0) {
      setOfficialCharacters((current) => {
        const next = [...selectedOfficialCharacters];
        current.forEach((item) => {
          if (!next.some((selected) => selected.id === item.id)) {
            next.push(item);
          }
        });
        return next;
      });
    }
  }, [selectedCharacterIds]);

  const trimmedQuery = query.trim();
  const hasSearchQuery = trimmedQuery.length > 0;

  const filteredOfficialPresets = useMemo(() => {
    const keyword = trimmedQuery.toLowerCase();
    if (!keyword) return OFFICIAL_CHARACTER_PRESETS;
    return OFFICIAL_CHARACTER_PRESETS.filter((preset) =>
      `${preset.name} ${preset.style} ${preset.description}`
        .toLowerCase()
        .includes(keyword)
    );
  }, [trimmedQuery]);
  const visibleOfficialPresets = useMemo(() => {
    if (activeTab !== 'liked') return filteredOfficialPresets;
    return filteredOfficialPresets.filter((preset) =>
      likedOfficialIds.includes(preset.id)
    );
  }, [activeTab, filteredOfficialPresets, likedOfficialIds]);

  const filteredCharacters = useMemo(() => {
    const keyword = trimmedQuery.toLowerCase();
    if (!keyword) return characters;
    return characters.filter((character) =>
      `${character.name} ${character.description || ''}`
        .toLowerCase()
        .includes(keyword)
    );
  }, [characters, trimmedQuery]);

  const applySelectedIds = useCallback(
    (
      nextIds: string[],
      sourceCharacters = characters,
      sourceOfficialCharacters = officialCharacters
    ) => {
      const nextSelectedCharacters = getSelectedCharacters(
        [...sourceCharacters, ...sourceOfficialCharacters],
        nextIds
      );
      const referenceIds = uniqueIds(
        nextSelectedCharacters.flatMap(
          (character) => character.referenceImageIds
        )
      ).slice(0, MAX_IMAGE_REFERENCE_IDS);
      onSelectedCharacterIdsChange(nextIds);
      onSelectedCharactersChange(nextSelectedCharacters);
      onSelectedReferenceIdsChange(referenceIds);
    },
    [
      characters,
      officialCharacters,
      onSelectedCharacterIdsChange,
      onSelectedCharactersChange,
      onSelectedReferenceIdsChange
    ]
  );

  const reportLimitOrError = (message: string) => {
    setInlineNotice(message);
    setError(message);
  };

  const toggleCharacter = (character: ImageCharacterCard) => {
    setInlineNotice('');
    setClearedSelection(null);
    if (selectedCharacterIds.includes(character.id)) {
      applySelectedIds(
        selectedCharacterIds.filter((id) => id !== character.id)
      );
      return;
    }
    if (selectedCharacterIds.length >= MAX_CHARACTER_REFERENCE_GROUPS) {
      reportLimitOrError(
        t('references.character.maxCharacters', {
          count: MAX_CHARACTER_REFERENCE_GROUPS
        }) as string
      );
      return;
    }
    const nextIds = [...selectedCharacterIds, character.id];
    const nextCharacters = getSelectedCharacters(
      [...characters, ...officialCharacters],
      nextIds
    );
    const referenceCount = uniqueIds(
      nextCharacters.flatMap((item) => item.referenceImageIds)
    ).length;
    if (referenceCount > MAX_IMAGE_REFERENCE_IDS) {
      reportLimitOrError(
        t('references.maxImages', { count: MAX_IMAGE_REFERENCE_IDS }) as string
      );
      return;
    }
    applySelectedIds(nextIds);
  };

  const toggleOfficialPreset = async (preset: OfficialCharacterPreset) => {
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    setInlineNotice('');
    setClearedSelection(null);
    const officialId = getOfficialCharacterId(preset.id);
    if (selectedCharacterIds.includes(officialId)) {
      applySelectedIds(selectedCharacterIds.filter((id) => id !== officialId));
      return;
    }
    if (selectedCharacterIds.length >= MAX_CHARACTER_REFERENCE_GROUPS) {
      reportLimitOrError(
        t('references.character.maxCharacters', {
          count: MAX_CHARACTER_REFERENCE_GROUPS
        }) as string
      );
      return;
    }
    setMaterializingId(preset.id);
    setError('');
    try {
      const savedMap = readOfficialReferenceMap();
      let referenceId = savedMap[preset.id];
      if (!referenceId) {
        const payload = await imageUrlToReferencePayload(preset.imageUrl);
        const reference = await uploadImageReference({
          imageBase64: payload.imageBase64,
          mimeType: payload.mimeType,
          role: 'character',
          label: preset.name,
          description: preset.description
        });
        referenceId = reference.id;
        writeOfficialReferenceMap({
          ...savedMap,
          [preset.id]: referenceId
        });
      }
      const officialCharacter = officialPresetToCharacter(preset, referenceId);
      const nextOfficialCharacters = [
        officialCharacter,
        ...officialCharacters.filter((item) => item.id !== officialId)
      ];
      setOfficialCharacters(nextOfficialCharacters);
      applySelectedIds(
        [...selectedCharacterIds, officialId],
        characters,
        nextOfficialCharacters
      );
      setStatusText(
        t('references.character.officialImported', {
          name: preset.name
        }) as string
      );
    } catch (error) {
      reportLimitOrError(
        error instanceof Error
          ? error.message
          : (t('references.character.officialImportFailed') as string)
      );
    } finally {
      setMaterializingId(null);
    }
  };

  const handleClearSearch = () => {
    setQuery('');
    searchInputRef.current?.focus();
  };

  const handleClearSelected = () => {
    if (selectedCharacterIds.length === 0) return;
    setClearedSelection(selectedCharacterIds);
    setInlineNotice('');
    applySelectedIds([]);
  };

  const handleUndoClearSelected = () => {
    if (!clearedSelection) return;
    applySelectedIds(clearedSelection);
    setClearedSelection(null);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="creator-reference-modal creator-character-picker-modal creator-nested-reference-modal z-[107] gap-0 p-0"
        overlayClassName="creator-reference-modal-backdrop creator-nested-reference-modal-backdrop"
        showCloseButton={false}
        aria-label={t('references.character.title') as string}
      >
        <div className="creator-reference-modal-head">
          <div>
            <DialogTitle asChild>
              <span>{t('references.character.title')}</span>
            </DialogTitle>
            <DialogDescription asChild>
              <small>{t('references.character.subtitle')}</small>
            </DialogDescription>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t('preview.close') as string}
            onClick={onClose}
          >
            <X data-icon="inline-start" />
          </Button>
        </div>

        <div className="creator-character-picker-toolbar">
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              if (value === 'liked') {
                setLikedOfficialIds(readLikedOfficialCharacterIds());
              }
              setActiveTab(value as CharacterPickerTab);
            }}
          >
            <TabsList className="creator-character-picker-tabs">
              <TabsTrigger
                value="discover"
                className={cn(activeTab === 'discover' && 'active')}
              >
                <Sparkles data-icon="inline-start" />
                {t('references.character.discover')}
              </TabsTrigger>
              <TabsTrigger
                value="mine"
                className={cn(activeTab === 'mine' && 'active')}
              >
                <UserRound data-icon="inline-start" />
                {t('references.character.mine')}
              </TabsTrigger>
              <TabsTrigger
                value="liked"
                className={cn(activeTab === 'liked' && 'active')}
              >
                <Heart data-icon="inline-start" />
                {t('references.character.liked')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <label className="creator-character-picker-search">
            <Search size={15} aria-hidden="true" />
            <Input
              ref={searchInputRef}
              value={query}
              placeholder={t('references.character.search') as string}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
            {hasSearchQuery ? (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="creator-character-search-clear"
                aria-label={t('upload.clearSearch', {
                  defaultValue: '清除搜索'
                })}
                onClick={handleClearSearch}
              >
                <X size={14} />
              </Button>
            ) : null}
          </label>
        </div>

        {inlineNotice ? (
          <div className="creator-character-picker-notice" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{inlineNotice}</span>
          </div>
        ) : null}

        {clearedSelection ? (
          <div className="creator-inline-undo-bar creator-character-undo-bar" role="status">
            <span>
              {t('references.character.clearedSelection', {
                defaultValue: '已清空所选角色'
              })}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleUndoClearSelected}
            >
              <RotateCcw size={14} />
              {t('upload.undoClear', { defaultValue: '撤销清空' })}
            </Button>
          </div>
        ) : null}

        {activeTab === 'discover' || activeTab === 'liked' ? (
          visibleOfficialPresets.length > 0 ? (
            <StaggeredImageGrid
              className="creator-character-discover-grid"
              observeAdditions
            >
              {visibleOfficialPresets.map((preset) => {
                const officialId = getOfficialCharacterId(preset.id);
                const selected = selectedCharacterIds.includes(officialId);
                const busy = materializingId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="ghost"
                    aria-pressed={selected}
                    className={`creator-character-discover-card ${
                      selected ? 'selected' : ''
                    }`}
                    disabled={busy}
                    onClick={() => void toggleOfficialPreset(preset)}
                  >
                    <img
                      src={preset.imageUrl}
                      alt={preset.name}
                      width={320}
                      height={420}
                      loading="lazy"
                      decoding="async"
                    />
                    {selected ? (
                      <i
                        className="creator-character-selected-badge"
                        aria-hidden="true"
                      >
                        <Check size={13} />
                      </i>
                    ) : null}
                    <span>
                      <strong>{preset.name}</strong>
                      <small>{preset.style}</small>
                    </span>
                    {busy && (
                      <em>
                        <Loader2
                          data-icon="inline-start"
                          className="creator-spin-icon"
                        />
                      </em>
                    )}
                  </Button>
                );
              })}
            </StaggeredImageGrid>
          ) : (
            <div className="creator-reference-modal-state">
              {hasSearchQuery ? <Search size={20} /> : <Heart size={20} />}
              <span>
                {hasSearchQuery
                  ? t('references.character.searchEmpty', {
                      defaultValue: '没有匹配当前关键词的角色。'
                    })
                  : activeTab === 'liked'
                    ? t('references.character.likedEmpty')
                    : t('references.character.officialEmpty')}
              </span>
              {hasSearchQuery ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleClearSearch}
                >
                  {t('upload.clearSearch', { defaultValue: '清除搜索' })}
                </Button>
              ) : null}
            </div>
          )
        ) : !isAuthenticated ? (
          <div className="creator-reference-modal-state">
            <UserRound size={20} />
            <span>
              {t('references.character.loginRequired', {
                defaultValue: '登录后可查看并复用你的个人角色卡。'
              })}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRequireLogin}
            >
              <LogIn size={15} />
              {t('references.character.loginAction', {
                defaultValue: '立即登录'
              })}
            </Button>
          </div>
        ) : loading ? (
          <div className="creator-reference-modal-state">
            <Loader2 size={18} className="creator-spin-icon" />
            <span>{t('references.character.loading')}</span>
          </div>
        ) : loadError ? (
          <div className="creator-reference-modal-state" role="alert">
            <AlertCircle size={20} />
            <span>{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLoadNonce((value) => value + 1)}
            >
              <RefreshCw size={15} />
              {t('preview.retryLoad', { defaultValue: '重新加载' })}
            </Button>
          </div>
        ) : filteredCharacters.length > 0 ? (
          <div className="creator-character-my-list">
            {filteredCharacters.map((character) => {
              const selected = selectedCharacterIds.includes(character.id);
              const cover = character.references[0]?.thumbnailUrl;
              return (
                <Button
                  key={character.id}
                  type="button"
                  variant="ghost"
                  aria-pressed={selected}
                  className={`creator-character-my-card ${
                    selected ? 'selected' : ''
                  }`}
                  onClick={() => toggleCharacter(character)}
                >
                  {cover ? (
                    <img
                      src={cover}
                      alt={character.name}
                      width={64}
                      height={58}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className="creator-character-empty-thumb">
                      <ImageIcon size={18} />
                    </span>
                  )}
                  <span>
                    <strong>{character.name}</strong>
                    <small>
                      {t('references.character.referenceCount', {
                        count: character.referenceImageIds.length
                      })}
                    </small>
                  </span>
                </Button>
              );
            })}
          </div>
        ) : (
          <div className="creator-reference-modal-state">
            {hasSearchQuery ? <Search size={20} /> : <UserRound size={20} />}
            <span>
              {hasSearchQuery
                ? t('references.character.searchEmpty', {
                    defaultValue: '没有匹配当前关键词的角色。'
                  })
                : t('references.character.empty')}
            </span>
            {hasSearchQuery ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleClearSearch}
              >
                {t('upload.clearSearch', { defaultValue: '清除搜索' })}
              </Button>
            ) : null}
          </div>
        )}

        <footer className="creator-character-picker-footer">
          <span className="creator-character-picker-count">
            {t('references.character.selectedSummary', {
              count: selectedCharacterIds.length,
              max: MAX_CHARACTER_REFERENCE_GROUPS,
              defaultValue: `已选 ${selectedCharacterIds.length} / ${MAX_CHARACTER_REFERENCE_GROUPS} 个角色`
            })}
          </span>
          <div className="creator-character-picker-footer-actions">
            {selectedCharacterIds.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleClearSelected}
              >
                {t('references.character.clearSelected', {
                  defaultValue: '清空已选'
                })}
              </Button>
            ) : null}
            <SharedButton
              type="button"
              size="sm"
              className="studio-action"
              underlay={<ControlGlass />}
              onClick={onClose}
            >
              {t('references.character.done', { defaultValue: '完成' })}
            </SharedButton>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
