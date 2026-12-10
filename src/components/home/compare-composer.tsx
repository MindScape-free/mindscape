'use client';

import { useRef, useState, type DragEvent, type ReactNode, type Ref } from 'react';
import { ArrowLeftRight, ArrowRight, FileText, Globe, Loader2, Paperclip, Shuffle, X } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { AnimatedComposerInput } from '@/components/mind-map/animated-composer-input';
import { COMPOSER_CONTROL_CLASS, COMPOSER_CTA_CLASS, COMPOSER_FIELD_CLASS, COMPOSER_WELL_CLASS } from '@/components/mind-map/composer-styles';
import { getCompareInputError, MAX_COMPARE_TOPIC_LENGTH } from '@/lib/compare-input';
import { cn } from '@/lib/utils';

const FIRST_EXAMPLES = ['e.g. Solar power', 'e.g. Geothermal power', 'e.g. Hydropower'] as const;
const SECOND_EXAMPLES = ['e.g. Wind power', 'e.g. Tidal power', 'e.g. Nuclear power'] as const;

type SideProps = {
  value: string;
  file: { name: string } | null;
  onChange: (value: string) => void;
  onAttach: () => void;
  onRemove: () => void;
  onDropFiles: (files: File[]) => void;
};

function CompareSide({
  side, value, file, onChange, onAttach, onRemove, onDropFiles, busy, inputRef, onSubmit,
}: SideProps & {
  side: 'A' | 'B'; busy: boolean; inputRef?: Ref<HTMLInputElement>; onSubmit: () => void;
}) {
  const isFirst = side === 'A';
  const id = isFirst ? 'hero-topic-input' : 'hero-topic-2-input';
  const order = isFirst ? 'first' : 'second';
  const ready = Boolean(value.trim() || file);
  const dragDepth = useRef(0);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const handleDrop = (event: DragEvent<HTMLElement>) => {
    const files = Array.from(event.dataTransfer.files || []);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setIsDropTarget(false);
    if (!busy) onDropFiles(files);
  };

  return (
    <section
      aria-label={isFirst ? 'Side A' : 'Side B'}
      onDragEnter={(event) => {
        if (busy || !Array.from(event.dataTransfer.types).includes('Files')) return;
        dragDepth.current += 1;
        setIsDropTarget(true);
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setIsDropTarget(false);
      }}
      onDrop={handleDrop}
      className={cn(
        'flex min-w-0 flex-col gap-2.5 rounded-2xl border p-3 text-left sm:p-3.5',
        'border-white/[0.08] bg-white/[0.025]',
        isDropTarget && 'border-primary ring-2 ring-primary/45',
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className={cn(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold',
          isFirst ? 'bg-primary/15 text-violet-200' : 'bg-sky-400/10 text-sky-300',
        )}>{side}</span>
        <label htmlFor={id} className="min-w-0 flex-1 text-sm font-semibold text-foreground">
          {isFirst ? 'First topic' : 'Second topic'}<span className="sr-only"> to compare</span>
        </label>
        {ready && <span aria-hidden="true" className="text-[11px] font-semibold text-emerald-300">Ready</span>}
      </div>
      <AnimatedComposerInput
        id={id}
        ref={inputRef}
        examples={isFirst ? FIRST_EXAMPLES : SECOND_EXAMPLES}
        placeholderText={file ? 'Optional topic label' : undefined}
        aria-describedby="compare-input-help"
        disabled={busy}
        maxLength={MAX_COMPARE_TOPIC_LENGTH}
        value={value}
        className={COMPOSER_FIELD_CLASS}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) onSubmit();
        }}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {file && (
          <span className="flex min-w-0 max-w-full flex-1 items-center gap-1.5 text-xs text-muted-foreground" title={file.name}>
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">{file.name}</span>
            <button
              type="button"
              aria-label={'Remove attached file for ' + order + ' topic'}
              onClick={onRemove}
              disabled={busy}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </span>
        )}
        <button
          type="button"
          onClick={onAttach}
          disabled={busy}
          aria-label={(file ? 'Replace file for ' : 'Attach file for ') + order + ' topic'}
          className={COMPOSER_CONTROL_CLASS}
        >
          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
          {file ? 'Replace file' : 'Attach file'}
        </button>
      </div>
    </section>
  );
}

export function CompareComposer({
  first, second, firstInputRef, useWeb, onUseWebChange, onSwap, onExample, onSubmit, isGenerating, isReadingFiles, children,
}: {
  first: SideProps;
  second: SideProps;
  firstInputRef?: Ref<HTMLInputElement>;
  useWeb: boolean;
  onUseWebChange: (value: boolean) => void;
  onSwap: () => void;
  onExample: () => void;
  onSubmit: () => void;
  isGenerating: boolean;
  isReadingFiles: boolean;
  children?: ReactNode;
}) {
  const hasFiles = Boolean(first.file || second.file);
  const hasFirst = Boolean(first.value.trim() || first.file);
  const hasSecond = Boolean(second.value.trim() || second.file);
  const busy = isGenerating || isReadingFiles;
  const inputError = hasFirst && hasSecond
    ? getCompareInputError(first.value, second.value, Boolean(first.file), Boolean(second.file))
    : null;
  const progress = isReadingFiles ? 'Reading attachment…'
    : inputError || (hasFirst && hasSecond ? 'Both sides ready' : 'Add something to both sides');

  return (
    <div className={cn(COMPOSER_WELL_CLASS, 'space-y-3.5 text-left')}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <p id="compare-input-help" className="text-sm text-muted-foreground">Type a topic or attach a file on each side. See what they share and where they differ.</p>
        {!hasFirst && !hasSecond && (
          <div className="flex flex-wrap items-center gap-2">
          <Link href="/demo/compare" className={COMPOSER_CONTROL_CLASS}>See a sample</Link>
          <button type="button" disabled={busy} onClick={onExample} className={COMPOSER_CONTROL_CLASS}>
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            Try a pair
          </button>
          </div>
        )}
      </div>

      <div className="grid min-w-0 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <CompareSide {...first} side="A" busy={busy} inputRef={firstInputRef} onSubmit={onSubmit} />
        <button
          type="button"
          aria-label="Swap comparison sides"
          title="Swap sides"
          onClick={onSwap}
          disabled={busy || (!hasFirst && !hasSecond)}
          className="flex h-9 items-center justify-center gap-1.5 justify-self-center rounded-full border border-white/10 bg-white/[0.04] px-2.5 text-xs font-semibold text-muted-foreground hover:bg-white/10 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 sm:w-9 sm:px-0"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          <span className="sm:hidden">Swap sides</span>
        </button>
        <CompareSide {...second} side="B" busy={busy} onSubmit={onSubmit} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-white/[0.08] px-0.5 pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <label className="flex min-h-8 cursor-pointer items-center gap-1.5 text-xs font-medium text-foreground has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
            <input
              type="checkbox"
              checked={!hasFiles && useWeb}
              disabled={hasFiles || busy}
              aria-describedby="compare-web-help"
              onChange={(event) => onUseWebChange(event.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            Use web sources
          </label>
          {children}
          <span id="compare-web-help" className="basis-full text-xs text-muted-foreground">{hasFiles ? "Web search is off when you attach files." : "Optional for text topics; useful when facts change over time."}</span>
        </div>
        <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2.5 sm:w-auto">
          <span role="status" className={cn('text-xs', inputError ? 'text-amber-300' : 'text-muted-foreground')}>{progress}</span>
          <Button
            type="button"
            aria-label="Compare Topics"
            disabled={busy || !hasFirst || !hasSecond || Boolean(inputError)}
            onClick={onSubmit}
            className={cn(COMPOSER_CTA_CLASS, 'w-full sm:w-auto')}
          >
            {isGenerating ? (
              <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Comparing…</>
            ) : (
              <>Compare <ArrowRight className="h-4 w-4" aria-hidden="true" /></>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
