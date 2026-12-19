export type CanvasSourcePreview = { label: string; topic?: string; detail?: string };

const sourceLabels: Readonly<Record<string, string>> = {
  image: 'Uploaded image',
  pdf: 'PDF document',
  text: 'Pasted text',
  website: 'Website',
  youtube: 'YouTube video',
  multi: 'Combined sources',
};

function compact(value: unknown, limit: number) {
  if (typeof value !== 'string') return undefined;
  const text = value.slice(0, limit + 1).replace(/\s+/g, ' ').trim();
  return text.length > limit ? text.slice(0, limit).trimEnd() + '…' : text || undefined;
}

export function canvasSourcePreview(type: string, input: { file?: unknown; text?: unknown }): CanvasSourcePreview {
  const label = Object.hasOwn(sourceLabels, type) ? sourceLabels[type] : 'Submitted source';
  const topic = compact(input.text, 150);
  if (type === 'text') return { label, topic, detail: compact(input.file, 180) };
  if ((type === 'website' || type === 'youtube') && typeof input.file === 'string') {
    try {
      const url = new URL(input.file);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return { label, topic, detail: compact(url.hostname, 100) };
      }
    } catch {
      // Leave invalid addresses to the generation flow's existing error handling.
    }
  }
  return { label, topic };
}

export function canvasLoadingTitle({ savedTitle, isSaved, topic, source, streamedTitle }: {
  savedTitle?: string;
  isSaved: boolean;
  topic?: string | null;
  source?: CanvasSourcePreview;
  streamedTitle?: string;
}) {
  return savedTitle?.trim() || (isSaved ? 'Opening saved map' :
    topic?.trim() || source?.topic || streamedTitle || source?.label || 'New mind map');
}
