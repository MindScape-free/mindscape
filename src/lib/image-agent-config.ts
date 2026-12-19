export interface ImageStyleOption {
  value: string;
  label: string;
  promptHint?: string;
}

export interface QuickChipOption {
  label: string;
  text: string;
}

export interface AspectRatioOption {
  value: '1:1' | '16:9' | '9:16';
  label: string;
  enabled: boolean;
}

export interface ImageAgentConfig {
  enabled: boolean;
  enableConceptIdeation: boolean;
  enableSafetyPreflight: boolean;
  enableAutoStyleSuggestion: boolean;
  defaultStyle: string;
  maxPromptWords: number;
  customInstruction: string;
  ideationInstruction: string;
  enableThumbnailTarget: boolean;
  enableNodeTarget: boolean;
  styles: ImageStyleOption[];
  quickChips: QuickChipOption[];
  moods: string[];
  lighting: string[];
  compositions: string[];
  colorPalettes: string[];
  aspectRatios: AspectRatioOption[];
}

export const IMAGE_AGENT_ID = 'builtin-image-director';

export const DEFAULT_IMAGE_STYLES: ImageStyleOption[] = [
  { value: 'none', label: 'Auto' },
  {
    value: 'minimal illustration',
    label: 'Minimal',
    promptHint: 'clean lines, negative space, soft neutral colors, high-end editorial design aesthetic',
  },
  {
    value: 'editorial illustration',
    label: 'Editorial',
    promptHint: 'thoughtful magazine-quality illustration, clear visual storytelling, balanced composition',
  },
  {
    value: 'cinematic photography',
    label: 'Cinematic',
    promptHint: 'movie-like lighting, dramatic shadows, natural depth of field, high-budget film aesthetic',
  },
  {
    value: 'three-dimensional render',
    label: '3D Render',
    promptHint: 'clean 3D studio render, soft global illumination, tactile PBR materials',
  },
  {
    value: 'watercolor illustration',
    label: 'Watercolor',
    promptHint: 'soft bleeding edges, textured paper, vibrant washes, organic color blending',
  },
  {
    value: 'anime',
    label: 'Anime',
    promptHint: 'Studio Ghibli inspired aesthetic, vibrant cel-shading, expressive atmospheric lighting',
  },
  {
    value: 'oil-painting',
    label: 'Oil Paint',
    promptHint: 'rich impasto textures, visible brushstrokes, classic canvas aesthetic',
  },
];

export const DEFAULT_QUICK_CHIPS: QuickChipOption[] = [
  { label: '+ Minimalist', text: 'clean minimalist composition' },
  { label: '+ No text', text: 'no text, no watermarks, no logos' },
  { label: '+ Soft light', text: 'soft natural studio lighting' },
  { label: '+ Single focal', text: 'single clear focal subject' },
];

export const DEFAULT_MOODS = ['Calm', 'Focused', 'Dramatic', 'Vibrant', 'Warm'];
export const DEFAULT_LIGHTING = ['Soft Studio', 'Natural Daylight', 'Golden Hour', 'High Contrast', 'Ambient'];
export const DEFAULT_COMPOSITIONS = ['Centered Focal', 'Wide Establishing', 'Isometric', 'Close-up Macro'];
export const DEFAULT_COLOR_PALETTES = ['Neutral', 'Warm Earth', 'Cool Slate', 'Vibrant Contrast', 'Monochrome'];
export const DEFAULT_ASPECT_RATIOS: AspectRatioOption[] = [
  { value: '1:1', label: 'Square', enabled: true },
  { value: '16:9', label: 'Landscape', enabled: true },
  { value: '9:16', label: 'Portrait', enabled: true },
];

export const DEFAULT_IMAGE_AGENT_CONFIG: ImageAgentConfig = {
  enabled: true,
  enableConceptIdeation: true,
  enableSafetyPreflight: true,
  enableAutoStyleSuggestion: true,
  defaultStyle: 'none',
  maxPromptWords: 65,
  customInstruction: '',
  ideationInstruction: '',
  enableThumbnailTarget: true,
  enableNodeTarget: true,
  styles: DEFAULT_IMAGE_STYLES,
  quickChips: DEFAULT_QUICK_CHIPS,
  moods: DEFAULT_MOODS,
  lighting: DEFAULT_LIGHTING,
  compositions: DEFAULT_COMPOSITIONS,
  colorPalettes: DEFAULT_COLOR_PALETTES,
  aspectRatios: DEFAULT_ASPECT_RATIOS,
};

export interface ImageConceptIdea {
  title: string;
  approach: 'Literal Scene' | 'Visual Metaphor' | 'Clean Diagram';
  prompt: string;
}

export interface PreflightWarning {
  code: 'TEXT_OVERLAY' | 'BRAND_OR_WATERMARK';
  message: string;
  cleanedPrompt: string;
}

const TEXT_OVERLAY_RE = /\b(with text|text saying|words reading|typography|lettering|captions?|subtitles?|labels?|infographic)\b/i;
const BRAND_WATERMARK_RE = /\b(watermark|signature|logo|brand name|trademark)\b/i;

export function runImagePromptPreflight(prompt: string): PreflightWarning | null {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  if (BRAND_WATERMARK_RE.test(trimmed)) {
    const cleaned = trimmed
      .replace(/\b(with\s+)?(a\s+)?(watermark|signature|logo|brand name|trademark)s?\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return {
      code: 'BRAND_OR_WATERMARK',
      message: 'Logos and watermarks are stripped by the renderer. Clean the prompt for better results.',
      cleanedPrompt: cleaned || trimmed,
    };
  }

  if (TEXT_OVERLAY_RE.test(trimmed)) {
    const cleaned = trimmed
      .replace(/\b(with\s+)?(text|typography|lettering|captions?|subtitles?|labels?)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return {
      code: 'TEXT_OVERLAY',
      message: 'Image models often garble rendered text. Consider a pure visual scene without lettering.',
      cleanedPrompt: cleaned ? `${cleaned}, no text or lettering` : trimmed,
    };
  }

  return null;
}

export function slugifyStyleValue(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
}

function sanitizeStringList(raw: unknown, fallback: string[], maxItems = 16): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, 48);
    if (!cleaned || cleaned.toLowerCase() === 'none') continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : [...fallback];
}

function sanitizeStyles(raw: unknown): ImageStyleOption[] {
  if (!Array.isArray(raw)) return DEFAULT_IMAGE_STYLES.map(s => ({ ...s }));
  const seen = new Set<string>(['none']);
  const out: ImageStyleOption[] = [{ value: 'none', label: 'Auto' }];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const label = typeof candidate.label === 'string' ? candidate.label.trim().slice(0, 32) : '';
    const rawValue = typeof candidate.value === 'string' ? candidate.value.trim().slice(0, 64) : '';
    const value = rawValue === 'none' ? 'none' : rawValue || slugifyStyleValue(label);
    if (!value || !label || value === 'none') continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const promptHint =
      typeof candidate.promptHint === 'string' && candidate.promptHint.trim()
        ? candidate.promptHint.trim().slice(0, 240)
        : undefined;
    out.push(promptHint ? { value, label, promptHint } : { value, label });
    if (out.length >= 24) break;
  }
  return out.length > 1 ? out : DEFAULT_IMAGE_STYLES.map(s => ({ ...s }));
}

function sanitizeQuickChips(raw: unknown): QuickChipOption[] {
  if (!Array.isArray(raw)) return DEFAULT_QUICK_CHIPS.map(c => ({ ...c }));
  const seen = new Set<string>();
  const out: QuickChipOption[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const label = typeof candidate.label === 'string' ? candidate.label.trim().slice(0, 32) : '';
    const text = typeof candidate.text === 'string' ? candidate.text.trim().slice(0, 120) : '';
    if (!label || !text) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, text });
    if (out.length >= 12) break;
  }
  return out.length > 0 ? out : DEFAULT_QUICK_CHIPS.map(c => ({ ...c }));
}

function sanitizeAspectRatios(raw: unknown): AspectRatioOption[] {
  if (!Array.isArray(raw)) return DEFAULT_ASPECT_RATIOS.map(a => ({ ...a }));
  const allowedValues = new Set<AspectRatioOption['value']>(['1:1', '16:9', '9:16']);
  const byValue = new Map<AspectRatioOption['value'], AspectRatioOption>();
  for (const def of DEFAULT_ASPECT_RATIOS) byValue.set(def.value, { ...def });
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const val = candidate.value as AspectRatioOption['value'];
    if (!allowedValues.has(val)) continue;
    const label =
      typeof candidate.label === 'string' && candidate.label.trim()
        ? candidate.label.trim().slice(0, 24)
        : byValue.get(val)!.label;
    const enabled = typeof candidate.enabled === 'boolean' ? candidate.enabled : true;
    byValue.set(val, { value: val, label, enabled });
  }
  const result = Array.from(byValue.values());
  if (!result.some(r => r.enabled)) {
    result[0] = { ...result[0], enabled: true };
  }
  return result;
}

export function sanitizeImageAgentConfig(raw: unknown): ImageAgentConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_IMAGE_AGENT_CONFIG };
  const input = raw as Record<string, unknown>;
  const maxWords = Number(input.maxPromptWords);
  const styles = sanitizeStyles(input.styles);
  const rawDefaultStyle =
    typeof input.defaultStyle === 'string' && input.defaultStyle.trim().length > 0
      ? input.defaultStyle.trim().slice(0, 64)
      : DEFAULT_IMAGE_AGENT_CONFIG.defaultStyle;
  const defaultStyle = styles.some(s => s.value === rawDefaultStyle) ? rawDefaultStyle : 'none';

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_IMAGE_AGENT_CONFIG.enabled,
    enableConceptIdeation:
      typeof input.enableConceptIdeation === 'boolean'
        ? input.enableConceptIdeation
        : DEFAULT_IMAGE_AGENT_CONFIG.enableConceptIdeation,
    enableSafetyPreflight:
      typeof input.enableSafetyPreflight === 'boolean'
        ? input.enableSafetyPreflight
        : DEFAULT_IMAGE_AGENT_CONFIG.enableSafetyPreflight,
    enableAutoStyleSuggestion:
      typeof input.enableAutoStyleSuggestion === 'boolean'
        ? input.enableAutoStyleSuggestion
        : DEFAULT_IMAGE_AGENT_CONFIG.enableAutoStyleSuggestion,
    defaultStyle,
    maxPromptWords:
      Number.isFinite(maxWords) && maxWords >= 25 && maxWords <= 120
        ? Math.round(maxWords)
        : DEFAULT_IMAGE_AGENT_CONFIG.maxPromptWords,
    customInstruction:
      typeof input.customInstruction === 'string'
        ? input.customInstruction.trim().slice(0, 1000)
        : DEFAULT_IMAGE_AGENT_CONFIG.customInstruction,
    ideationInstruction:
      typeof input.ideationInstruction === 'string'
        ? input.ideationInstruction.trim().slice(0, 1000)
        : DEFAULT_IMAGE_AGENT_CONFIG.ideationInstruction,
    enableThumbnailTarget:
      typeof input.enableThumbnailTarget === 'boolean'
        ? input.enableThumbnailTarget
        : DEFAULT_IMAGE_AGENT_CONFIG.enableThumbnailTarget,
    enableNodeTarget:
      typeof input.enableNodeTarget === 'boolean'
        ? input.enableNodeTarget
        : DEFAULT_IMAGE_AGENT_CONFIG.enableNodeTarget,
    styles,
    quickChips: sanitizeQuickChips(input.quickChips),
    moods: sanitizeStringList(input.moods, DEFAULT_MOODS),
    lighting: sanitizeStringList(input.lighting, DEFAULT_LIGHTING),
    compositions: sanitizeStringList(input.compositions, DEFAULT_COMPOSITIONS),
    colorPalettes: sanitizeStringList(input.colorPalettes, DEFAULT_COLOR_PALETTES),
    aspectRatios: sanitizeAspectRatios(input.aspectRatios),
  };
}

export function buildImageAgentUpsertSql(config: ImageAgentConfig): string {
  const sanitized = sanitizeImageAgentConfig(config);
  const escapedJson = JSON.stringify(sanitized, null, 2).replace(/'/g, "''");
  return [
    'INSERT INTO public.builtin_agent_settings (agent_id, config, updated_at)',
    `VALUES ('${IMAGE_AGENT_ID}', '${escapedJson}'::jsonb, now())`,
    'ON CONFLICT (agent_id) DO UPDATE SET',
    '  config = EXCLUDED.config,',
    '  updated_at = EXCLUDED.updated_at;',
  ].join('\n');
}
