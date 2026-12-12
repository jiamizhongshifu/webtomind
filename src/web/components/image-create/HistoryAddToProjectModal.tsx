import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Folder, Loader2, Search, X } from 'lucide-react';
import type { Project } from '@/services/workspace-api';
import { Button } from '@/shared/ui/radix/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/shared/ui/radix/dialog';
import { Input } from '@/shared/ui/radix/input';

interface HistoryAddToProjectModalProps {
  open: boolean;
  projects: Project[];
  loading: boolean;
  savingId: string | null;
  error: string;
  onClose: () => void;
  onSave: (project: Project) => void;
}

export function HistoryAddToProjectModal({
  open,
  projects,
  loading,
  savingId,
  error,
  onClose,
  onSave
}: HistoryAddToProjectModalProps) {
  const { t } = useTranslation('imageCreate');
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const closeDisabled = Boolean(savingId);
  const showSearch = !loading && projects.length > 5;
  const trimmedQuery = query.trim().toLowerCase();

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const filteredProjects = useMemo(() => {
    if (!trimmedQuery) return projects;
    return projects.filter((project) =>
      `${project.name || ''} ${project.description || ''}`
        .toLowerCase()
        .includes(trimmedQuery)
    );
  }, [projects, trimmedQuery]);

  const handleClearSearch = () => {
    setQuery('');
    searchInputRef.current?.focus();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !closeDisabled) onClose();
      }}
    >
      <DialogContent
        className="creator-project-picker gap-0 border-0 p-0"
        onEscapeKeyDown={(event) => {
          if (closeDisabled) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (closeDisabled) event.preventDefault();
        }}
      >
        <DialogHeader className="creator-project-picker-head">
          <div>
            <DialogTitle asChild>
              <h2>{t('preview.addToProject')}</h2>
            </DialogTitle>
            <DialogDescription asChild>
              <p>{t('preview.addToProjectHint')}</p>
            </DialogDescription>
          </div>
        </DialogHeader>
        <div className="creator-project-picker-body">
          {showSearch ? (
            <label className="creator-project-picker-search">
              <Search size={15} aria-hidden="true" />
              <Input
                ref={searchInputRef}
                value={query}
                placeholder={t('preview.addToProjectSearch', {
                  defaultValue: '搜索项目名称…'
                })}
                disabled={closeDisabled}
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
              {query ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="creator-project-picker-search-clear"
                  aria-label={t('upload.clearSearch', {
                    defaultValue: '清除搜索'
                  })}
                  onClick={handleClearSearch}
                >
                  <X size={14} />
                </Button>
              ) : null}
            </label>
          ) : null}
          {loading ? (
            <div className="creator-project-picker-empty">
              <Loader2 size={16} className="creator-spin-icon" />
              <span>{t('preview.addToProjectLoading')}</span>
            </div>
          ) : filteredProjects.length > 0 ? (
            filteredProjects.map((project) => {
              const isSavingThis = savingId === project.id;
              return (
                <Button
                  key={project.id}
                  type="button"
                  variant="ghost"
                  className="creator-project-picker-item"
                  disabled={Boolean(savingId)}
                  aria-busy={isSavingThis || undefined}
                  onClick={() => onSave(project)}
                >
                  <span className="creator-project-picker-icon">
                    {project.icon || <Folder size={16} aria-hidden="true" />}
                  </span>
                  <span className="creator-project-picker-copy">
                    <strong>
                      {project.name || t('preview.untitledProject')}
                    </strong>
                    <small>
                      {t('preview.addToProjectCardCount', {
                        count: project.summaryCount || 0
                      })}
                    </small>
                  </span>
                  {isSavingThis && (
                    <span className="creator-project-picker-saving">
                      <Loader2 size={14} className="creator-spin-icon" />
                      {t('preview.addToProjectSaving')}
                    </span>
                  )}
                </Button>
              );
            })
          ) : trimmedQuery ? (
            <div className="creator-project-picker-empty">
              <span>
                {t('preview.addToProjectNoMatches', {
                  defaultValue: '没有匹配的项目。'
                })}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleClearSearch}
              >
                {t('upload.clearSearch', { defaultValue: '清除搜索' })}
              </Button>
            </div>
          ) : (
            <div className="creator-project-picker-empty">
              {t('preview.addToProjectNoProjects')}
            </div>
          )}
          {error && (
            <p className="creator-project-picker-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
