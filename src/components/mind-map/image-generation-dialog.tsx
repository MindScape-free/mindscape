'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ImageIcon,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Wand2,
} from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ideateImageConceptsAction } from '@/app/actions/nodes';
import {
  DEFAULT_ASPECT_RATIOS,
  DEFAULT_COLOR_PALETTES,
  DEFAULT_COMPOSITIONS,
  DEFAULT_IMAGE_STYLES,
  DEFAULT_LIGHTING,
  DEFAULT_MOODS,
  DEFAULT_QUICK_CHIPS,
  runImagePromptPreflight,
  type AspectRatioOption,
  type ImageConceptIdea,
  type ImageStyleOption,
  type QuickChipOption,
} from '@/lib/image-agent-config';

interface ImageGenerationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerate: (settings: ImageSettings) => void | Promise<void>;
  nodeName: string;
  nodeDescription: string;
  initialPrompt: string;
  onEnhancePrompt: (
    prompt: string,
    style?: string,
    composition?: string,
    mood?: string,
    colorPalette?: string,
    lighting?: string
  ) => Promise<string>;
  isEnhancing: boolean;
  target?: 'node' | 'thumbnail';
}

export interface ImageSettings {
  initialPrompt: string;
  enhancedPrompt: string;
  model: string;
  aspectRatio: '1:1' | '16:9' | '9:16';
  style: string;
  composition?: string;
  mood?: string;
  colorPalette?: string;
  lighting?: string;
  width: number;
  height: number;
}

const SIZES = {
  '1:1': { width: 1024, height: 1024 },
  '16:9': { width: 1024, height: 576 },
  '9:16': { width: 576, height: 1024 },
} as const;

const FRAME_CLASS: Record<ImageSettings['aspectRatio'], string> = {
  '1:1': 'h-5 w-5',
  '16:9': 'h-3.5 w-6',
  '9:16': 'h-6 w-3.5',
};

type Model = { id: string; label: string; provider: string };
type AgentFlags = {
  enableConceptIdeation?: boolean;
  enableSafetyPreflight?: boolean;
  enableAutoStyleSuggestion?: boolean;
  defaultStyle?: string;
  styles?: ImageStyleOption[];
  quickChips?: QuickChipOption[];
  moods?: string[];
  lighting?: string[];
  compositions?: string[];
  colorPalettes?: string[];
  aspectRatios?: AspectRatioOption[];
};
type Catalogue = {
  models: Model[];
  available: boolean;
  message?: string;
  agentConfig?: AgentFlags;
};

const selectField =
  'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function ImageGenerationDialog({
  isOpen,
  onClose,
  onGenerate,
  nodeName,
  nodeDescription,
  initialPrompt,
  onEnhancePrompt,
  isEnhancing,
  target = 'node',
}: ImageGenerationDialogProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [previousPrompt, setPreviousPrompt] = useState<string | null>(null);
  const [aspectRatio, setAspectRatio] = useState<ImageSettings['aspectRatio']>(
    target === 'thumbnail' ? '16:9' : '1:1'
  );
  const [style, setStyle] = useState('none');
  const [mood, setMood] = useState('none');
  const [lighting, setLighting] = useState('none');
  const [composition, setComposition] = useState('none');
  const [colorPalette, setColorPalette] = useState('none');
  const [model, setModel] = useState('auto');
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [error, setError] = useState('');
  const [availabilityCheck, setAvailabilityCheck] = useState(0);
  const [concepts, setConcepts] = useState<ImageConceptIdea[]>([]);
  const [isIdeating, setIsIdeating] = useState(false);
  const [ideationError, setIdeationError] = useState('');
  const generating = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const reset = setTimeout(() => {
      setPrompt(initialPrompt.slice(0, 2000));
      setPreviousPrompt(null);
      setAspectRatio(target === 'thumbnail' ? '16:9' : '1:1');
      setStyle('none');
      setMood('none');
      setLighting('none');
      setComposition('none');
      setColorPalette('none');
      setModel('auto');
      setError('');
      setConcepts([]);
      setIdeationError('');
    }, 0);
    return () => clearTimeout(reset);
  }, [isOpen, initialPrompt, target]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    const startCheck = setTimeout(() => {
      setCatalogue(null);
      void fetch('/api/generate-image', { cache: 'no-store', signal: controller.signal })
        .then(async response => {
          const data = await response.json();
          if (controller.signal.aborted) return;
          if (response.ok && data?.available === true && Array.isArray(data.models) && data.models.length > 0) {
            const agentConfig: AgentFlags | undefined = data.agentConfig;
            setCatalogue({ available: true, models: data.models, agentConfig });
            const defaultStyle = agentConfig?.defaultStyle;
            if (defaultStyle && defaultStyle !== 'none') {
              setStyle(prev => (prev === 'none' ? defaultStyle : prev));
            }
          } else {
            setCatalogue({
              models: [],
              available: false,
              message: data?.message || data?.error || 'Image generation is temporarily unavailable.',
            });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setCatalogue({
              models: [],
              available: false,
              message: 'Could not check the image service. Try again.',
            });
          }
        });
    }, 0);
    return () => {
      clearTimeout(startCheck);
      controller.abort();
    };
  }, [isOpen, availabilityCheck]);

  const agentFlags = catalogue?.agentConfig;
  const enableConceptIdeation = agentFlags?.enableConceptIdeation ?? true;
  const enableSafetyPreflight = agentFlags?.enableSafetyPreflight ?? true;
  const styleOptions = agentFlags?.styles?.length ? agentFlags.styles : DEFAULT_IMAGE_STYLES;
  const quickChips = agentFlags?.quickChips?.length ? agentFlags.quickChips : DEFAULT_QUICK_CHIPS;
  const moodOptions = ['none', ...(agentFlags?.moods?.length ? agentFlags.moods : DEFAULT_MOODS)];
  const lightingOptions = ['none', ...(agentFlags?.lighting?.length ? agentFlags.lighting : DEFAULT_LIGHTING)];
  const compositionOptions = ['none', ...(agentFlags?.compositions?.length ? agentFlags.compositions : DEFAULT_COMPOSITIONS)];
  const paletteOptions = ['none', ...(agentFlags?.colorPalettes?.length ? agentFlags.colorPalettes : DEFAULT_COLOR_PALETTES)];
  const aspectOptions = (agentFlags?.aspectRatios?.length ? agentFlags.aspectRatios : DEFAULT_ASPECT_RATIOS).filter(
    a => a.enabled
  );

  const preflightWarning = useMemo(
    () => (enableSafetyPreflight ? runImagePromptPreflight(prompt) : null),
    [enableSafetyPreflight, prompt]
  );

  async function handleEnhance() {
    setError('');
    const snapshot = prompt;
    try {
      const enhanced = await onEnhancePrompt(
        prompt,
        style,
        composition !== 'none' ? composition : undefined,
        mood !== 'none' ? mood : undefined,
        colorPalette !== 'none' ? colorPalette : undefined,
        lighting !== 'none' ? lighting : undefined
      );
      if (enhanced && enhanced.trim() !== snapshot.trim()) {
        setPreviousPrompt(snapshot);
        setPrompt(enhanced.slice(0, 2000));
      }
    } catch {
      setError('Could not enhance the prompt. You can edit it or try again.');
    }
  }

  async function handleIdeateConcepts() {
    if (isIdeating) return;
    setIsIdeating(true);
    setIdeationError('');
    try {
      const res = await ideateImageConceptsAction({
        nodeName,
        nodeDescription,
        target,
        style,
      });
      if (res.error) {
        setIdeationError(res.error);
      } else {
        setConcepts(res.concepts);
      }
    } catch {
      setIdeationError('Could not suggest concepts right now.');
    } finally {
      setIsIdeating(false);
    }
  }

  function applyPromptWithUndo(nextPrompt: string) {
    if (prompt.trim() !== nextPrompt.trim()) {
      setPreviousPrompt(prompt);
      setPrompt(nextPrompt.slice(0, 2000));
    }
  }

  function appendChip(chipText: string) {
    const trimmed = prompt.trim();
    if (trimmed.toLowerCase().includes(chipText.toLowerCase())) return;
    const separator = trimmed ? (trimmed.endsWith(',') || trimmed.endsWith('.') ? ' ' : ', ') : '';
    setPrompt(`${trimmed}${separator}${chipText}`.slice(0, 2000));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (generating.current || isEnhancing || !catalogue?.available || !prompt.trim()) return;
    generating.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      const queued = onGenerate({
        initialPrompt,
        enhancedPrompt: prompt.trim(),
        model,
        aspectRatio,
        style,
        ...(composition !== 'none' ? { composition } : {}),
        ...(mood !== 'none' ? { mood } : {}),
        ...(colorPalette !== 'none' ? { colorPalette } : {}),
        ...(lighting !== 'none' ? { lighting } : {}),
        ...SIZES[aspectRatio],
      });
      if (queued) await queued;
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not generate the image. Try again.');
    } finally {
      generating.current = false;
      setIsSubmitting(false);
    }
  }

  const chosen = model === 'auto' ? catalogue?.models[0] : catalogue?.models.find(item => item.id === model);
  const activeTags = [
    styleOptions.find(s => s.value === style)?.label,
    mood !== 'none' ? mood : null,
    lighting !== 'none' ? lighting : null,
    composition !== 'none' ? composition : null,
    colorPalette !== 'none' ? colorPalette : null,
  ].filter((v): v is string => Boolean(v && v !== 'Auto'));

  const previewRatioClass =
    aspectRatio === '16:9' ? 'aspect-video' : aspectRatio === '9:16' ? 'aspect-[9/16] max-h-48 mx-auto' : 'aspect-square max-h-48 mx-auto';

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto p-5 sm:p-6">
        <DialogHeader className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              {target === 'thumbnail' ? 'Create Map Cover' : 'Illustrate Node'}
            </DialogTitle>
            <span className="inline-flex items-center rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs text-muted-foreground">
              {catalogue?.available ? 'Ready · Free Tier' : catalogue ? 'Unavailable' : 'Checking…'}
            </span>
          </div>
          <DialogDescription className="text-xs sm:text-sm">
            {target === 'thumbnail' ? 'Cover artwork for ' : 'Visual illustration for '}
            <span className="font-medium text-foreground">{nodeName}</span>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="mt-2 space-y-5">
          <fieldset className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" disabled={isSubmitting}>
            {/* Left Column: Creative Controls */}
            <div className="space-y-4">
              {/* Prompt Editor */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="image-studio-prompt" className="text-sm font-medium text-foreground">
                    Prompt
                  </label>
                  <span className="text-xs tabular-nums text-muted-foreground">{prompt.length} / 2000</span>
                </div>
                <Textarea
                  id="image-studio-prompt"
                  value={prompt}
                  maxLength={2000}
                  rows={5}
                  placeholder="Describe the scene, subject, and atmosphere..."
                  className="resize-y bg-background/80 text-sm leading-relaxed"
                  onChange={event => setPrompt(event.target.value)}
                />

                {/* Prompt Toolbar */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!prompt.trim() || isEnhancing}
                    onClick={handleEnhance}
                  >
                    <Wand2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {isEnhancing ? 'Enhancing…' : 'Enhance prompt'}
                  </Button>
                  {previousPrompt !== null && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPrompt(previousPrompt);
                        setPreviousPrompt(null);
                      }}
                    >
                      <Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Undo
                    </Button>
                  )}
                  {prompt !== initialPrompt && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => applyPromptWithUndo(initialPrompt.slice(0, 2000))}
                    >
                      <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Reset
                    </Button>
                  )}
                </div>

                {/* Quick Modifier Chips */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {quickChips.map(chip => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => appendChip(chip.text)}
                      className="rounded-full border border-border bg-muted/30 px-2.5 py-0.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                {/* Safety Preflight Hint */}
                {preflightWarning && (
                  <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-2.5 text-xs text-foreground">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                      <span>{preflightWarning.message}</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 shrink-0 px-2 text-xs"
                      onClick={() => applyPromptWithUndo(preflightWarning.cleanedPrompt)}
                    >
                      Clean prompt
                    </Button>
                  </div>
                )}
              </div>

              {/* Aspect Ratio Cards */}
              <div className="space-y-2">
                <span className="text-sm font-medium text-foreground">Aspect ratio</span>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Aspect ratio">
                  {aspectOptions.map(option => {
                    const active = aspectRatio === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setAspectRatio(option.value)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40 hover:text-foreground'
                        }`}
                      >
                        <span
                          className={`rounded-sm border ${FRAME_CLASS[option.value]} ${
                            active ? 'border-primary bg-primary/20' : 'border-muted-foreground/50'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-medium">{option.label}</span>
                        <span className="text-[11px] text-muted-foreground">{option.value}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Style Pill Grid */}
              <div className="space-y-2">
                <span className="text-sm font-medium text-foreground">Visual style</span>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Visual style">
                  {styleOptions.map(option => {
                    const active = style === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setStyle(option.value)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active
                            ? 'border-primary bg-primary/15 text-foreground'
                            : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40 hover:text-foreground'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Art Direction Accordion */}
              <details className="rounded-xl border border-border bg-muted/10 p-3">
                <summary className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Art direction (mood, lighting, composition)
                </summary>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Mood</span>
                    <select className={selectField} value={mood} onChange={e => setMood(e.target.value)}>
                      {moodOptions.map(v => <option key={v} value={v}>{v === 'none' ? 'Auto' : v}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Lighting</span>
                    <select className={selectField} value={lighting} onChange={e => setLighting(e.target.value)}>
                      {lightingOptions.map(v => <option key={v} value={v}>{v === 'none' ? 'Auto' : v}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Composition</span>
                    <select className={selectField} value={composition} onChange={e => setComposition(e.target.value)}>
                      {compositionOptions.map(v => <option key={v} value={v}>{v === 'none' ? 'Auto' : v}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Color palette</span>
                    <select className={selectField} value={colorPalette} onChange={e => setColorPalette(e.target.value)}>
                      {paletteOptions.map(v => <option key={v} value={v}>{v === 'none' ? 'Auto' : v}</option>)}
                    </select>
                  </label>
                </div>
              </details>
            </div>

            {/* Right Column: Live Preview & Image Director Agent */}
            <div className="flex flex-col gap-4">
              {/* Aspect-locked Frame Preview */}
              <div className="rounded-xl border border-border bg-muted/15 p-3.5">
                <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {target === 'thumbnail' ? 'Cover preview' : 'Node frame'}
                  </span>
                  <span>{SIZES[aspectRatio].width}×{SIZES[aspectRatio].height}</span>
                </div>
                <div
                  className={`flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background/60 p-3 text-center ${previewRatioClass}`}
                >
                  <ImageIcon className="mb-1.5 h-6 w-6 text-muted-foreground/70" aria-hidden="true" />
                  <p className="line-clamp-3 text-xs text-muted-foreground">
                    {prompt.trim() || 'Your visual scene will appear here'}
                  </p>
                </div>
                {activeTags.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {activeTags.map(tag => (
                      <span
                        key={tag}
                        className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Image Director Agent: 3 Scene Concepts */}
              {enableConceptIdeation && (
                <div className="rounded-xl border border-border bg-muted/15 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <Lightbulb className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      AI Scene Ideas
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      disabled={isIdeating}
                      onClick={handleIdeateConcepts}
                    >
                      {isIdeating ? 'Thinking…' : concepts.length > 0 ? 'Refresh' : 'Suggest 3 ideas'}
                    </Button>
                  </div>
                  {ideationError && <p className="mt-2 text-xs text-destructive">{ideationError}</p>}
                  {concepts.length === 0 ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Let the Image Director propose 3 distinct visual directions for this topic.
                    </p>
                  ) : (
                    <div className="mt-2.5 space-y-2">
                      {concepts.map(concept => (
                        <button
                          key={concept.title}
                          type="button"
                          onClick={() => applyPromptWithUndo(concept.prompt)}
                          className="w-full rounded-lg border border-border bg-background/70 p-2.5 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground">{concept.title}</span>
                            <span className="text-[10px] text-muted-foreground">{concept.approach}</span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{concept.prompt}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Model & Allocation */}
              <details className="rounded-xl border border-border bg-muted/10 p-3">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                  Model · {chosen ? `${chosen.label} (${chosen.provider})` : 'Auto'}
                </summary>
                <label className="mt-2.5 block space-y-1 text-xs">
                  <span className="text-muted-foreground">Image model</span>
                  <select
                    className={selectField}
                    value={model}
                    disabled={!catalogue?.available}
                    onChange={event => setModel(event.target.value)}
                  >
                    <option value="auto">Auto (free allocation)</option>
                    {catalogue?.models.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.label} · {item.provider}
                      </option>
                    ))}
                  </select>
                </label>
              </details>
            </div>
          </fieldset>

          {/* Service Availability & Status */}
          <div
            role="status"
            className={
              catalogue?.available === false
                ? 'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-sm text-foreground'
                : 'text-xs text-muted-foreground'
            }
          >
            <span>
              {!catalogue
                ? 'Checking image availability.'
                : !catalogue.available
                  ? catalogue.message || 'No free image renderer is available.'
                  : target === 'thumbnail'
                    ? 'Progress appears on your map cover. You can keep working while it renders.'
                    : 'Progress appears in Image Gallery. You can keep working while it renders.'}
            </span>
            {catalogue?.available === false && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9"
                onClick={() => {
                  setCatalogue(null);
                  setAvailabilityCheck(value => value + 1);
                }}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Check again
              </Button>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-foreground">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!catalogue?.available || !prompt.trim() || isEnhancing || isSubmitting}>
              <ImageIcon className="mr-2 h-4 w-4" aria-hidden="true" />
              {target === 'thumbnail' ? 'Generate thumbnail' : 'Generate image'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
