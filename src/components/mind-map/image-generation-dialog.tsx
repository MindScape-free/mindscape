'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImageIcon, Wand2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

interface ImageGenerationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerate: (settings: ImageSettings) => void | Promise<void>;
  nodeName: string;
  nodeDescription: string;
  initialPrompt: string;
  onEnhancePrompt: (prompt: string, style?: string, composition?: string, mood?: string, colorPalette?: string, lighting?: string) => Promise<string>;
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
type Model = { id: string; label: string; provider: string };
type Catalogue = { models: Model[]; available: boolean; message?: string };
const field = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm';

export function ImageGenerationDialog({
  isOpen, onClose, onGenerate, nodeName, initialPrompt, onEnhancePrompt, isEnhancing, target = 'node',
}: ImageGenerationDialogProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [aspectRatio, setAspectRatio] = useState<ImageSettings['aspectRatio']>(target === 'thumbnail' ? '16:9' : '1:1');
  const [style, setStyle] = useState('none');
  const [model, setModel] = useState('auto');
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [error, setError] = useState('');
  const [availabilityCheck, setAvailabilityCheck] = useState(0);
  const generating = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const reset = setTimeout(() => {
      setPrompt(initialPrompt.slice(0, 2000));
      setAspectRatio(target === 'thumbnail' ? '16:9' : '1:1');
      setStyle('none');
      setModel('auto');
      setError('');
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
            setCatalogue({ available: true, models: data.models });
          } else {
            setCatalogue({ models: [], available: false, message: data?.message || data?.error || 'Image generation is temporarily unavailable.' });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setCatalogue({ models: [], available: false, message: 'Could not check the image service. Try again.' });
        });
    }, 0);
    return () => { clearTimeout(startCheck); controller.abort(); };
  }, [isOpen, availabilityCheck]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (generating.current || isEnhancing || !catalogue?.available || !prompt.trim()) return;
    generating.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      const queued = onGenerate({ initialPrompt, enhancedPrompt: prompt.trim(), model, aspectRatio, style, ...SIZES[aspectRatio] });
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
  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Generate image</DialogTitle>
          <DialogDescription>{target === 'thumbnail' ? 'Thumbnail for ' : 'Illustration for '}{nodeName}. Free allocation only; no branded fallback.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <fieldset className="space-y-4" disabled={isSubmitting}>
            <div className="space-y-2">
              <label htmlFor="image-studio-prompt" className="text-sm font-medium">Prompt</label>
              <Textarea id="image-studio-prompt" value={prompt} maxLength={2000} rows={4} onChange={event => setPrompt(event.target.value)} />
              <Button type="button" variant="ghost" size="sm" disabled={!prompt.trim() || isEnhancing} onClick={async () => {
                setError('');
                try {
                  const enhanced = await onEnhancePrompt(prompt, style);
                  if (enhanced) setPrompt(enhanced.slice(0, 2000));
                } catch {
                  setError('Could not enhance the prompt. You can edit it or try again.');
                }
              }}>
                <Wand2 className="mr-2 h-4 w-4" aria-hidden="true" />
                {isEnhancing ? 'Enhancing…' : 'Enhance prompt (uses text provider)'}
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-2 text-sm">
                <span>Aspect ratio</span>
                <select className={field} value={aspectRatio} onChange={event => setAspectRatio(event.target.value as ImageSettings['aspectRatio'])}>
                  <option value="1:1">Square · 1:1</option>
                  <option value="16:9">Landscape · 16:9</option>
                  <option value="9:16">Portrait · 9:16</option>
                </select>
              </label>
              <label className="space-y-2 text-sm">
                <span>Style</span>
                <select className={field} value={style} onChange={event => setStyle(event.target.value)}>
                  <option value="none">Auto</option>
                  <option value="minimal illustration">Minimal illustration</option>
                  <option value="editorial illustration">Editorial illustration</option>
                  <option value="cinematic photography">Cinematic</option>
                  <option value="three-dimensional render">3D render</option>
                  <option value="watercolor illustration">Watercolor</option>
                </select>
              </label>
            </div>
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-sm font-medium">Advanced · Model</summary>
              <label className="mt-3 block space-y-2 text-sm">
                <span>Image model</span>
                <select className={field} value={model} disabled={!catalogue?.available} onChange={event => setModel(event.target.value)}>
                  <option value="auto">Auto (free allocation)</option>
                  {catalogue?.models.map(item => <option key={item.id} value={item.id}>{item.label} · {item.provider}</option>)}
                </select>
              </label>
            </details>
          </fieldset>
          <div role="status" className={catalogue?.available === false ? "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-sm text-foreground" : "min-h-5 text-sm text-muted-foreground"}>
            <span>{!catalogue ? 'Checking image availability.'
              : !catalogue.available ? catalogue.message || 'No free image renderer is available.'
              : chosen?.label + ' · ' + chosen?.provider}</span>
            {catalogue?.available === false && (
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => {
                setCatalogue(null);
                setAvailabilityCheck(value => value + 1);
              }}>Check again</Button>
            )}
          </div>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-foreground">{error}</p>}
          {catalogue?.available && <p className="text-sm text-muted-foreground">{target === 'thumbnail' ? 'Watch progress on the map cover.' : 'Watch progress in Image Gallery.'} You can keep working while the image is generated.</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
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
