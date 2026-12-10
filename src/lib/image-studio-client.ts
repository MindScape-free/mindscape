export type ImageRenderSettings = {
  prompt: string;
  model?: string;
  style?: string;
  composition?: string;
  mood?: string;
  colorPalette?: string;
  lighting?: string;
  width: number;
  height: number;
};

export type ImageRenderResult = { imageUrl: string; model: string; provider: string; modelId: string };

export async function generateStudioImage(settings: ImageRenderSettings): Promise<ImageRenderResult> {
  const response = await fetch('/api/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...settings, requestId: crypto.randomUUID() }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Image generation failed. Try again.');
  if (typeof data?.imageUrl !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(data.imageUrl)) {
    throw new Error('The image renderer returned no usable image.');
  }
  return data;
}

/** Seed editable artwork from the intended subject, never from the map layout. */
export function buildTopicArtworkPrompt(subject: string, details?: string, parentTopic?: string): string {
  const clean = (value: string | undefined, limit: number) =>
    (value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit).trim();
  const title = clean(subject, 240) || 'the selected topic';
  const detail = clean(details, 400);
  const parent = clean(parentTopic, 160);
  return [
    'One coherent editorial image with a clear focal point: ' + title + '.',
    parent && parent.toLowerCase() !== title.toLowerCase() ? 'Subject area: ' + parent + '.' : '',
    detail && detail.toLowerCase() !== title.toLowerCase() ? 'Relevant visual context: ' + detail : '',
    'Show the actual subject if it can be seen. For an abstract idea, depict one recognizable real-world example of it. Keep the subject prominent against an uninterrupted background.',
  ].filter(Boolean).join(' ');
}

/** A cover depicts what the subject looks like in use, not the structure of its notes. */
export function buildLibraryCoverPrompt(topic: string): string {
  const title = topic.replace(/\s+/g, ' ').trim().slice(0, 180);
  const framing = 'Wide, edge-to-edge composition with one focal subject. A natural photographic scene, no superimposed lettering.';
  if (/\bfigma\b|\b(?:ui|ux|interface|product) design\b|\bwireframing\b/i.test(title)) {
    return 'Editorial photograph of a product designer at a sunlit studio desk, reviewing a mobile app prototype. A hand holds a plain generic smartphone over a paper mockup, next to colorful swatches. Close-up on hands and the screen, with hardware edges out of frame. ' + framing;
  }
  if (/\b(?:google|web) search\b|\bsearch (?:engine|interface|results|tool)\b/i.test(title)) {
    return 'Editorial photograph from behind a researcher at a laptop. The display shows a web search bar and a vertical list of search results with softly blurred words. Daylight, concrete desk, coffee mug softly out of focus. ' + framing;
  }
  if (/\bmind[ -]?map(?:s|ping)?\b|\bvisual brainstorming\b/i.test(title)) {
    return 'Editorial photograph of a small team planning a digital product around a wooden studio table, one person pointing at a laptop with a single softly blurred app window. A blank notebook and a pencil sit in the foreground. ' + framing;
  }
  return 'Editorial photograph of ' + (title || 'the subject') + ' as it appears in the real world. If the topic is abstract, choose one recognizable activity, object, or environment that demonstrates its practical use. Show that example from eye level in natural light. ' + framing + ' Use a scene, not a diagram or infographic.';
}

export const DEFAULT_MAP_COVER = '/map-cover.svg';

export function getMapCover(src?: string | null): string {
  if (!src) return DEFAULT_MAP_COVER;
  try {
    const host = new URL(src, 'https://mindscape.invalid').hostname.toLowerCase();
    if (host === 'pollinations.ai' || host.endsWith('.pollinations.ai')) return DEFAULT_MAP_COVER;
  } catch {
    // Local assets and app-owned data URLs do not have an upstream host.
  }
  return src;
}
