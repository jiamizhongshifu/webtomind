import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Copy, Sparkles } from 'lucide-react';
import type { VisualMoodboard } from '@/shared/create-workspace-v2';
import { Button, IconButton, Textarea } from '@/shared/ui';

const MAX_GUIDELINE_LINES = 12;

interface MoodboardDetailSummaryProps {
  board: VisualMoodboard;
  isEnglish: boolean;
  guidelinesDraft: string;
  savingGuidelines: boolean;
  analyzing?: boolean;
  onGuidelinesChange: (value: string) => void;
  onSaveGuidelines: () => void;
}

export function MoodboardDetailSummary({
  board,
  isEnglish,
  guidelinesDraft,
  savingGuidelines,
  analyzing = false,
  onGuidelinesChange,
  onSaveGuidelines
}: MoodboardDetailSummaryProps) {
  const [keywordsCopied, setKeywordsCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const guidelineLineCount = guidelinesDraft
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean).length;
  const guidelineOverflow = guidelineLineCount > MAX_GUIDELINE_LINES;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyKeywords = async () => {
    if (!board.keywords.length) return;
    try {
      await navigator.clipboard?.writeText(board.keywords.join(', '));
      setKeywordsCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setKeywordsCopied(false);
        copyTimerRef.current = null;
      }, 1600);
    } catch {
      setKeywordsCopied(false);
    }
  };

  const handleGuidelinesKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (event.nativeEvent.isComposing || savingGuidelines) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onSaveGuidelines();
    }
  };

  const profile =
    board.tasteProfile ||
    (isEnglish
      ? 'Analyze this moodboard to turn its shared visual language into reusable creation guidance.'
      : '分析这个情绪板，把参考图共同的视觉语言转化为可复用的创作指导。');

  return (
    <section
      className={`moodboard-detail-summary${analyzing ? ' is-analyzing' : ''}`}
      aria-label="Taste profile"
      aria-busy={analyzing}
    >
      <article>
        <h2>{isEnglish ? 'Taste profile' : '风格画像'}</h2>
        {analyzing ? (
          <div className="moodboard-analysis-skeleton" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        ) : (
          <p>{profile}</p>
        )}
      </article>
      <article>
        <header>
          <h2>{isEnglish ? 'Keywords' : '关键词'}</h2>
          {board.keywords.length > 0 ? (
            <IconButton
              label={
                keywordsCopied
                  ? isEnglish
                    ? 'Keywords copied'
                    : '关键词已复制'
                  : isEnglish
                    ? 'Copy keywords'
                    : '复制关键词'
              }
              variant="ghost"
              size="sm"
              icon={keywordsCopied ? <Check /> : <Copy />}
              onClick={() => void handleCopyKeywords()}
            />
          ) : null}
        </header>
        {analyzing ? (
          <div
            className="moodboard-analysis-keyword-skeleton"
            aria-hidden="true"
          >
            <span />
            <span />
            <span />
            <span />
          </div>
        ) : board.keywords.length > 0 ? (
          <div className="moodboard-detail-keywords">
            {board.keywords.map((keyword) => (
              <span key={keyword}>{keyword}</span>
            ))}
          </div>
        ) : (
          <p>{isEnglish ? 'No keywords yet.' : '分析后会生成关键词。'}</p>
        )}
      </article>
      <article>
        <h2>{isEnglish ? 'Guidelines' : '生成指导'}</h2>
        {analyzing ? (
          <div className="moodboard-analysis-skeleton" aria-hidden="true">
            <span />
            <span />
          </div>
        ) : board.isOwner ? (
          <div className="moodboard-detail-guidelines-editor">
            <Textarea
              value={guidelinesDraft}
              rows={5}
              maxLength={3600}
              placeholder={
                isEnglish
                  ? 'One reusable generation rule per line'
                  : '每行填写一条可复用的生成规则'
              }
              aria-label={isEnglish ? 'Generation guidelines' : '生成指导'}
              onChange={(event) => onGuidelinesChange(event.target.value)}
              onKeyDown={handleGuidelinesKeyDown}
            />
            <div className="moodboard-guidelines-footer">
              <span
                className="creator-upload-field-count"
                data-overflow={guidelineOverflow || undefined}
              >
                {guidelineLineCount} / {MAX_GUIDELINE_LINES}
                {guidelineOverflow
                  ? isEnglish
                    ? ' (first 12 kept)'
                    : '（保存前 12 条）'
                  : ''}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={savingGuidelines}
                onClick={onSaveGuidelines}
              >
                {savingGuidelines
                  ? isEnglish
                    ? 'Saving…'
                    : '保存中…'
                  : isEnglish
                    ? 'Save guidelines'
                    : '保存指导'}
              </Button>
            </div>
          </div>
        ) : board.guidelines.length > 0 ? (
          <ul>
            {board.guidelines.map((guideline) => (
              <li key={guideline}>{guideline}</li>
            ))}
          </ul>
        ) : (
          <p>
            {board.isOfficial
              ? isEnglish
                ? 'Guidelines belong to your personal copy. Add this preset to your moodboards to write your own instructions.'
                : '生成指导属于用户自己的创作指令。把预设添加到你的情绪板后，即可自行填写。'
              : isEnglish
                ? 'Add instructions that should remain stable across generations.'
                : '每行填写一条需要在创作中保持稳定的视觉规则。'}
          </p>
        )}
      </article>
      <span className="moodboard-detail-analysis-state">
        <Sparkles />
        {analyzing
          ? isEnglish
            ? 'Analyzing moodboard'
            : '正在分析情绪板'
          : board.analysisStatus === 'ready'
            ? isEnglish
              ? 'Analyzed'
              : '已分析'
            : isEnglish
              ? 'Analysis available'
              : '可进行分析'}
      </span>
    </section>
  );
}
