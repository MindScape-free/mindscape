'use client';

/**
 * Shared "Knowledge Pack" PDF typesetter.
 *
 * The previous exporters hand-positioned every line with a running `y` cursor and
 * only checked for page overflow before a block started, which produced cramped
 * line spacing, headings stranded at page bottoms and text running past the
 * margin. This module renders the pack with a proper page grid: a cover page,
 * an optional table of contents with real page numbers, consistent typography,
 * callout panels, running headers/footers and page-aware paragraph flow.
 */

import { jsPDF } from 'jspdf';
import type { CompareData } from '@/types/mind-map';

type RGB = [number, number, number];

export type KnowledgePackPageSize = 'a4' | 'letter';

export interface KnowledgePackOptions {
  /** A4 (default) or US Letter. */
  pageSize?: KnowledgePackPageSize;
  /** Draw a designed title page with document metadata. */
  includeCoverPage?: boolean;
  /** Insert a contents page with page numbers. */
  includeTableOfContents?: boolean;
  /** Append a references section built from source links. */
  includeReferences?: boolean;
  brandName?: string;
  brandUrl?: string;
}

/** Loosely typed map shape so both the canvas and library payloads fit. */
export interface KnowledgePackSource {
  topic?: string;
  shortTitle?: string;
  summary?: string;
  thought?: string;
  mode?: string;
  depth?: string;
  sourceType?: string;
  sourceFileType?: string;
  sourceUrl?: string;
  createdAt?: string | number | Date;
  subTopics?: any[];
  compareData?: CompareData | any;
  searchSources?: any[];
  pdfContext?: { summary?: string; concepts?: Array<{ title?: string; description?: string }> } | null;
  [key: string]: any;
}

interface ResolvedOptions {
  pageSize: KnowledgePackPageSize;
  includeCoverPage: boolean;
  includeTableOfContents: boolean;
  includeReferences: boolean;
  brandName: string;
  brandUrl: string;
}

interface TocEntry {
  title: string;
  page: number;
}

interface PassResult {
  doc: jsPDF;
  entries: TocEntry[];
}

const PALETTE = {
  ink: [23, 25, 36] as RGB,
  body: [58, 63, 78] as RGB,
  muted: [124, 131, 146] as RGB,
  faint: [154, 160, 173] as RGB,
  hairline: [223, 226, 234] as RGB,
  accent: [101, 61, 199] as RGB,
  accentSoft: [244, 240, 255] as RGB,
  emerald: [5, 118, 87] as RGB,
  emeraldSoft: [233, 248, 243] as RGB,
  amber: [167, 105, 12] as RGB,
  amberSoft: [255, 246, 229] as RGB,
  rose: [170, 45, 55] as RGB,
  roseSoft: [252, 240, 241] as RGB,
  blue: [30, 79, 168] as RGB,
  blueSoft: [235, 242, 255] as RGB,
  panel: [246, 247, 251] as RGB,
};

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

/**
 * jsPDF's built-in fonts only encode WinAnsi, so smart quotes, arrows, emoji and
 * non-Latin scripts come out as garbage glyphs. Normalise them to printable
 * equivalents before anything is measured or drawn.
 */
const GLYPH_MAP: Array<[RegExp, string]> = [
  [/[\u2018\u2019\u201A\u201B\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u201F\u2033]/g, '"'],
  [/[\u2013\u2014\u2212]/g, '-'],
  [/\u2026/g, '...'],
  [/\u00A0/g, ' '],
  [/\u2192/g, '->'],
  [/\u2190/g, '<-'],
  [/\u21D2/g, '=>'],
  [/\u00D7/g, 'x'],
  [/\u2265/g, '>='],
  [/\u2264/g, '<='],
  [/\u2248/g, '~'],
  [/\u2260/g, '!='],
  [/\u00B0/g, ' deg'],
  [/[\u200B-\u200D\uFEFF]/g, ''],
];

function clean(value: unknown): string {
  if (value === null || value === undefined) return '';
  let out = String(value);
  for (const [pattern, replacement] of GLYPH_MAP) out = out.replace(pattern, replacement);
  return out
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '')
    .trim();
}

function cleanMultiline(value: unknown): string {
  return String(value ?? '')
    .split(/\r?\n/)
    .map((line) => clean(line))
    .filter(Boolean)
    .join(' ');
}

function upper(value: string): string {
  return clean(value).toUpperCase();
}

function titleCase(value: string): string {
  return clean(value)
    .split(/\s+/)
    .map((word) => (word.length > 3 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

function formatDate(value: string | number | Date | undefined): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return new Date().toLocaleDateString();
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

function countNodes(items: any[] | undefined): number {
  let total = 0;
  for (const item of items ?? []) {
    total += 1;
    if (Array.isArray(item?.categories)) total += countNodes(item.categories);
    if (Array.isArray(item?.subCategories)) total += countNodes(item.subCategories);
  }
  return total;
}

export function getKnowledgePackStats(data: KnowledgePackSource): { sections: number; concepts: number } {
  const compare = data?.mode === 'compare' || !!data?.compareData;
  if (compare) {
    const cd = data.compareData ?? {};
    const dimensions = cd.dimensions?.length ?? 0;
    const unity = cd.unityNexus?.length ?? 0;
    return { sections: 3, concepts: dimensions + unity };
  }
  const subTopics = Array.isArray(data?.subTopics) ? data.subTopics : [];
  return { sections: subTopics.length, concepts: countNodes(subTopics) };
}

/** A file-name safe document base, e.g. `Quantum_Computing_Knowledge_Pack.pdf`. */
export function knowledgePackFileName(topic: string | undefined): string {
  const base = clean(topic || 'Knowledge')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${base || 'Knowledge'}_Knowledge_Pack.pdf`;
}

/* ------------------------------------------------------------------ */
/* Renderer                                                            */
/* ------------------------------------------------------------------ */

function resolveOptions(options: KnowledgePackOptions | undefined): ResolvedOptions {
  return {
    pageSize: options?.pageSize === 'letter' ? 'letter' : 'a4',
    includeCoverPage: options?.includeCoverPage !== false,
    includeTableOfContents: options?.includeTableOfContents !== false,
    includeReferences: options?.includeReferences !== false,
    brandName: options?.brandName || 'MindScape AI',
    brandUrl: options?.brandUrl || 'https://mindscape-free.vercel.app/',
  };
}

function renderPass(
  data: KnowledgePackSource,
  options: ResolvedOptions,
  tocPageCount: number,
  tocEntries: TocEntry[]
): PassResult {
  const doc = new jsPDF({ unit: 'mm', format: options.pageSize === 'letter' ? 'letter' : 'a4' });

  const PW = doc.internal.pageSize.getWidth();
  const PH = doc.internal.pageSize.getHeight();
  const M = 19; // page margin
  const CW = PW - M * 2; // content width
  const TOP = 27; // first baseline band below the running header
  const BOTTOM = PH - 20; // content must stop above the footer
  const FOOTER_Y = PH - 11;

  let y = TOP; // top edge of the next line, in mm
  const entries: TocEntry[] = [];

  /* ---------- primitives ---------- */

  const applyFont = (size: number, style: 'normal' | 'bold' | 'italic' | 'bolditalic' = 'normal', color: RGB = PALETTE.ink) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
  };

  const lineHeight = (size: number) => size * 0.3528 * 1.42;
  const baseline = (size: number) => size * 0.3528 * 0.78;

  const newPage = () => {
    doc.addPage();
    y = TOP;
  };

  const ensure = (height: number) => {
    if (y + height > BOTTOM) newPage();
  };

  const fitText = (text: string, maxWidth: number): string => {
    if (doc.getTextWidth(text) <= maxWidth) return text;
    let cut = text;
    while (cut.length > 1 && doc.getTextWidth(`${cut}...`) > maxWidth) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}...`;
  };

  interface ParagraphOptions {
    size?: number;
    style?: 'normal' | 'bold' | 'italic' | 'bolditalic';
    color?: RGB;
    indent?: number;
    width?: number;
    spacingBefore?: number;
    spacingAfter?: number;
    ruleColor?: RGB;
    align?: 'left' | 'center';
  }

  /** Wraps, flows across pages and keeps a consistent rhythm. */
  const paragraph = (value: unknown, opts: ParagraphOptions = {}) => {
    const text = cleanMultiline(value);
    if (!text) return;
    const size = opts.size ?? 10.5;
    const style = opts.style ?? 'normal';
    const color = opts.color ?? PALETTE.body;
    const indent = opts.indent ?? 0;
    const width = (opts.width ?? CW) - indent;
    if (width <= 8) return;

    if (opts.spacingBefore) y += opts.spacingBefore;
    applyFont(size, style, color);
    const lines = doc.splitTextToSize(text, width) as string[];
    const lh = lineHeight(size);
    const base = baseline(size);

    lines.forEach((line) => {
      if (y + lh > BOTTOM) newPage();
      applyFont(size, style, color);
      if (opts.align === 'center') {
        doc.text(line, M + indent + width / 2, y + base, { align: 'center' });
      } else {
        doc.text(line, M + indent, y + base);
      }
      if (opts.ruleColor) {
        doc.setFillColor(opts.ruleColor[0], opts.ruleColor[1], opts.ruleColor[2]);
        doc.rect(M + indent - 3.2, y - 0.6, 0.9, lh - 0.4, 'F');
      }
      y += lh;
    });

    y += opts.spacingAfter ?? 0;
  };

  const hairline = (spacingBefore = 0, spacingAfter = 0) => {
    y += spacingBefore;
    doc.setDrawColor(PALETTE.hairline[0], PALETTE.hairline[1], PALETTE.hairline[2]);
    doc.setLineWidth(0.3);
    doc.line(M, y, M + CW, y);
    y += spacingAfter;
  };

  const microLabel = (text: string, color: RGB, x = M, atY = y) => {
    applyFont(7.4, 'bold', color);
    doc.setCharSpace(0.55);
    doc.text(upper(text), x, atY);
    doc.setCharSpace(0);
  };

  const registerSection = (title: string) => {
    entries.push({ title: clean(title), page: doc.getCurrentPageInfo().pageNumber });
  };

  /** Level-1 section: accent tick, title, full-width rule. */
  const section = (title: string) => {
    const text = clean(title);
    applyFont(15, 'bold', PALETTE.ink);
    const lines = doc.splitTextToSize(text, CW - 7) as string[];
    const lh = lineHeight(15);
    const blockHeight = lines.length * lh;
    if (y > TOP) ensure(blockHeight + 26);
    else ensure(blockHeight + 10);

    registerSection(text);
    if (y > TOP) y += 7;

    doc.setFillColor(PALETTE.accent[0], PALETTE.accent[1], PALETTE.accent[2]);
    doc.roundedRect(M, y + 0.5, 1.8, blockHeight - 1.2, 0.9, 0.9, 'F');

    applyFont(15, 'bold', PALETTE.ink);
    lines.forEach((line) => {
      doc.text(line, M + 6, y + baseline(15));
      y += lh;
    });

    y += 2;
    hairline(0, 7);
  };

  /** Level-2 heading inside a section. */
  const subHeading = (title: string, color: RGB = PALETTE.ink) => {
    const text = clean(title);
    applyFont(11.5, 'bold', color);
    const lines = doc.splitTextToSize(text, CW - 4) as string[];
    const lh = lineHeight(11.5);
    ensure(lines.length * lh + lineHeight(10.5) * 2);
    y += 2.5;
    applyFont(11.5, 'bold', color);
    lines.forEach((line) => {
      doc.text(line, M + 4, y + baseline(11.5));
      y += lh;
    });
    y += 2;
  };

  /** Bulleted knowledge item: bold concept name with an indented body. */
  const item = (title: string, description?: unknown, indent = 2) => {
    const text = clean(title);
    if (!text) return;
    applyFont(10.5, 'bold', PALETTE.ink);
    const lines = doc.splitTextToSize(text, CW - indent - 6) as string[];
    const lh = lineHeight(10.5);
    ensure(lines.length * lh + 6);

    doc.setFillColor(PALETTE.accent[0], PALETTE.accent[1], PALETTE.accent[2]);
    doc.circle(M + indent + 1.3, y + 1.9, 0.85, 'F');

    applyFont(10.5, 'bold', PALETTE.ink);
    lines.forEach((line) => {
      doc.text(line, M + indent + 5.5, y + baseline(10.5));
      y += lh;
    });

    const body = cleanMultiline(description);
    if (body) {
      paragraph(body, { size: 9.6, indent: indent + 5.5, color: PALETTE.body, spacingAfter: 3 });
    } else {
      y += 1.5;
    }
  };

  /** Tinted callout box with an accent edge. Falls back to a ruled paragraph if it cannot fit. */
  const callout = (
    value: unknown,
    opts: { label?: string; tone?: 'accent' | 'emerald' | 'amber' | 'neutral'; italic?: boolean; size?: number } = {}
  ) => {
    const text = cleanMultiline(value);
    if (!text) return;
    const tone = opts.tone ?? 'accent';
    const bg = tone === 'emerald' ? PALETTE.emeraldSoft : tone === 'amber' ? PALETTE.amberSoft : tone === 'neutral' ? PALETTE.panel : PALETTE.accentSoft;
    const edge = tone === 'emerald' ? PALETTE.emerald : tone === 'amber' ? PALETTE.amber : tone === 'neutral' ? PALETTE.muted : PALETTE.accent;
    const size = opts.size ?? 10;
    const style = opts.italic ? 'italic' : 'normal';
    const pad = 5;
    const labelHeight = opts.label ? 5.6 : 0;
    const lh = lineHeight(size);

    applyFont(size, style, PALETTE.body);
    const lines = doc.splitTextToSize(text, CW - pad * 2 - 2) as string[];
    const boxHeight = pad * 2 + labelHeight + lines.length * lh;

    // Too tall for any single page: keep the reading rhythm with a ruled paragraph.
    if (boxHeight > BOTTOM - TOP) {
      paragraph(text, { size, style, color: PALETTE.body, indent: 5, ruleColor: edge, spacingAfter: 5 });
      return;
    }

    if (y + boxHeight > BOTTOM) newPage();

    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.roundedRect(M, y, CW, boxHeight, 2, 2, 'F');
    doc.setFillColor(edge[0], edge[1], edge[2]);
    doc.rect(M, y, 1.4, boxHeight, 'F');

    let cursor = y + pad;
    if (opts.label) {
      microLabel(opts.label, edge, M + pad + 1, cursor + 2.6);
      cursor += labelHeight;
    }

    applyFont(size, style, PALETTE.body);
    lines.forEach((line) => {
      doc.text(line, M + pad + 1, cursor + baseline(size));
      cursor += lh;
    });

    y += boxHeight + 6;
  };

  /* ---------- cover ---------- */

  const drawCover = () => {
    const topic = clean(data.topic) || 'Untitled Knowledge Pack';
    const stats = getKnowledgePackStats(data);
    const isCompare = data.mode === 'compare' || !!data.compareData;
    const cd = data.compareData ?? {};
    const compareRoot = cd.root ?? {};

    doc.setFillColor(PALETTE.accent[0], PALETTE.accent[1], PALETTE.accent[2]);
    doc.rect(0, 0, PW, 5, 'F');
    doc.setFillColor(PALETTE.panel[0], PALETTE.panel[1], PALETTE.panel[2]);
    doc.rect(0, PH - 46, PW, 46, 'F');

    microLabel('Knowledge Pack', PALETTE.accent, M, 48);
    applyFont(8.4, 'normal', PALETTE.faint);
    doc.text(isCompare ? 'Comparative analysis' : 'Structured study document', M, 55);

    applyFont(26, 'bold', PALETTE.ink);
    const title = isCompare && compareRoot.topic ? clean(compareRoot.topic) : topic;
    const titleLines = doc.splitTextToSize(title, CW) as string[];
    let coverY = 74;
    titleLines.slice(0, 4).forEach((line) => {
      doc.text(line, M, coverY + baseline(26));
      coverY += lineHeight(26);
    });

    if (data.shortTitle && clean(data.shortTitle).toLowerCase() !== topic.toLowerCase()) {
      coverY += 1;
      applyFont(11, 'italic', PALETTE.muted);
      doc.text(fitText(clean(data.shortTitle), CW), M, coverY + baseline(11));
      coverY += lineHeight(11);
    }

    coverY += 5;
    doc.setDrawColor(PALETTE.accent[0], PALETTE.accent[1], PALETTE.accent[2]);
    doc.setLineWidth(0.9);
    doc.line(M, coverY, M + 34, coverY);
    coverY += 11;

    // Metadata block pinned above the footer band.
    const metaY = PH - 108;

    const summary = cleanMultiline(
      data.summary || data.pdfContext?.summary || (isCompare ? compareRoot.description : '') || ''
    );
    if (summary) {
      // Clip the cover blurb so it can never collide with the metadata block,
      // which sits higher on shorter Letter pages than on A4.
      const maxSummaryLines = Math.max(2, Math.floor((metaY - 6 - coverY) / lineHeight(9.6)));
      applyFont(9.6, 'normal', PALETTE.body);
      const lines = doc.splitTextToSize(summary, CW - 8) as string[];
      let summaryY = coverY;
      lines.slice(0, maxSummaryLines).forEach((line) => {
        doc.text(line, M, summaryY + baseline(9.6));
        summaryY += lineHeight(9.6);
      });
      if (lines.length > maxSummaryLines) {
        doc.text('...', M, summaryY + baseline(9.6));
      }
    }

    applyFont(7.4, 'bold', PALETTE.faint);
    doc.setCharSpace(0.55);
    doc.text('DOCUMENT DETAILS', M, metaY);
    doc.setCharSpace(0);

    const meta: Array<[string, string]> = [];
    if (isCompare) {
      meta.push(['Format', 'Side-by-side comparison']);
      if (compareRoot.topics?.length) meta.push(['Topics', compareRoot.topics.join(' / ')]);
    } else {
      meta.push(['Sections', String(stats.sections)]);
      meta.push(['Concepts', String(stats.concepts)]);
    }
    if (data.depth) meta.push(['Depth', titleCase(data.depth)]);
    const sourceLabel =
      data.sourceType || data.sourceFileType
        ? titleCase(String(data.sourceType || data.sourceFileType))
        : data.sourceUrl
          ? 'Web source'
          : '';
    if (sourceLabel) meta.push(['Source', sourceLabel]);
    meta.push(['Generated', formatDate(data.createdAt)]);

    const columnWidth = CW / 2;
    meta.slice(0, 6).forEach(([label, value], index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = M + column * columnWidth;
      const rowY = metaY + 9 + row * 12;
      applyFont(7.2, 'bold', PALETTE.faint);
      doc.setCharSpace(0.4);
      doc.text(upper(label), x, rowY);
      doc.setCharSpace(0);
      applyFont(10, 'normal', PALETTE.ink);
      doc.text(fitText(clean(value), columnWidth - 8), x, rowY + 5.2);
    });

    applyFont(8.6, 'normal', PALETTE.muted);
    doc.text(`${options.brandName}`, M, PH - 30);
    applyFont(8.6, 'bold', PALETTE.ink);
    doc.text('Knowledge Pack', PW - M, PH - 30, { align: 'right' });
    applyFont(7.6, 'normal', PALETTE.faint);
    doc.text('Generated from your mind map. Read top to bottom, or use the contents page to jump.', M, PH - 23);
    doc.text(options.brandUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''), PW - M, PH - 23, { align: 'right' });
  };

  /* ---------- content ---------- */

  const isCompare = data.mode === 'compare' || !!data.compareData;
  const compareData: CompareData | any = data.compareData ?? {};
  const root = compareData.root ?? {};
  const topicName = clean(data.topic) || 'Untitled';

  const splitTopics = (): { a: string; b: string } => {
    const raw = clean(root.topic || topicName);
    const parts = raw.split(/\s+vs\.?\s+|\s+versus\s+/i);
    return {
      a: clean(root.topicA) || parts[0] || 'Topic A',
      b: clean(root.topicB) || parts[1] || 'Topic B',
    };
  };
  const topics = splitTopics();

  const buildReferences = () => {
    const refs: Array<{ label: string; url?: string; note?: string }> = [];
    const seen = new Set<string>();
    const push = (label: unknown, url?: unknown, note?: unknown) => {
      const cleanedLabel = clean(label);
      const cleanedUrl = clean(url);
      if (!cleanedLabel && !cleanedUrl) return;
      const key = `${cleanedLabel}|${cleanedUrl}`;
      if (seen.has(key)) return;
      seen.add(key);
      refs.push({ label: cleanedLabel || cleanedUrl, url: cleanedUrl || undefined, note: clean(note) || undefined });
    };

    (compareData.relevantLinks ?? []).forEach((link: any) => push(link?.title, link?.url, link?.description));
    (compareData.dimensions ?? []).forEach((dim: any) => {
      (dim?.sources ?? []).forEach((source: any) =>
        push(source?.claim, source?.url, source?.confidence ? `${source.confidence} confidence` : undefined)
      );
    });
    (data.searchSources ?? []).forEach((source: any) => push(source?.title, source?.url, source?.published));

    return refs;
  };

  const renderBody = () => {
    if (!options.includeCoverPage) {
      // Without a cover the first page becomes a compact masthead.
      microLabel('Knowledge Pack', PALETTE.accent, M, 20);
      applyFont(19, 'bold', PALETTE.ink);
      const lines = doc.splitTextToSize(topicName, CW) as string[];
      let headerY = 31;
      lines.slice(0, 3).forEach((line) => {
        doc.text(line, M, headerY + baseline(19));
        headerY += lineHeight(19);
      });
      y = headerY + 3;
      hairline(0, 7);
    }

    const overview = cleanMultiline(
      data.summary || data.pdfContext?.summary || (isCompare ? root.description : '') || ''
    );
    if (overview) {
      section('Overview');
      paragraph(overview, { spacingAfter: 2 });
      if (data.thought) {
        callout(data.thought, { label: 'Guiding idea', tone: 'neutral', italic: true, size: 9.8 });
      }
    } else if (data.thought) {
      callout(data.thought, { label: 'Guiding idea', tone: 'neutral', italic: true, size: 9.8 });
    }

    if (isCompare) {
      renderCompare();
    } else {
      renderSingle();
    }

    if (options.includeReferences) {
      const refs = buildReferences();
      if (refs.length) {
        section('References & Further Reading');
        paragraph('Sources collected while building this pack, in order of appearance.', {
          size: 9.4,
          color: PALETTE.muted,
          spacingAfter: 3,
        });
        refs.forEach((ref, index) => {
          applyFont(9.4, 'bold', PALETTE.ink);
          const labelLines = doc.splitTextToSize(`${index + 1}. ${ref.label}`, CW - 2) as string[];
          ensure(lineHeight(9.4) * labelLines.length + 8);
          labelLines.forEach((line) => {
            doc.text(line, M + 1, y + baseline(9.4));
            y += lineHeight(9.4);
          });
          if (ref.url) {
            applyFont(8.6, 'normal', PALETTE.blue);
            const url = fitText(ref.url, CW - 8);
            ensure(lineHeight(8.6) + 2);
            doc.text(url, M + 6, y + baseline(8.6));
            doc.link(M + 6, y - 0.6, doc.getTextWidth(url), lineHeight(8.6), { url: ref.url });
            y += lineHeight(8.6);
          }
          if (ref.note) {
            paragraph(ref.note, { size: 8.4, indent: 6, color: PALETTE.faint, spacingAfter: 2 });
          }
          y += 2.6;
        });
      }
    }
  };

  const renderSingle = () => {
    const subTopics = Array.isArray(data.subTopics) ? data.subTopics : [];
    subTopics.forEach((subTopic: any, index: number) => {
      const name = clean(subTopic?.name) || `Section ${index + 1}`;
      section(`${index + 1}. ${name}`);
      if (subTopic?.thought) {
        paragraph(subTopic.thought, { size: 9.8, style: 'italic', color: PALETTE.muted, spacingAfter: 3 });
      }

      (subTopic?.categories ?? []).forEach((category: any) => {
        const categoryName = clean(category?.name);
        if (!categoryName) return;
        subHeading(categoryName, PALETTE.accent);
        if (category?.thought) {
          paragraph(category.thought, { size: 9.4, style: 'italic', color: PALETTE.muted, spacingAfter: 2 });
        }
        (category?.subCategories ?? []).forEach((subCategory: any) => {
          item(subCategory?.name, subCategory?.description);
          if (subCategory?.insight) {
            paragraph(`Insight: ${clean(subCategory.insight)}`, {
              size: 8.8,
              style: 'italic',
              indent: 7.5,
              color: PALETTE.muted,
              spacingAfter: 2,
            });
          }
        });
        if (category?.insight) {
          paragraph(`Insight: ${clean(category.insight)}`, {
            size: 8.8,
            style: 'italic',
            color: PALETTE.muted,
            spacingAfter: 2,
          });
        }
        y += 1.5;
      });
    });
  };

  const renderCompare = () => {
    const unityNexus = compareData.unityNexus ?? [];
    const dimensions = compareData.dimensions ?? [];
    const horizon = compareData.synthesisHorizon ?? {};

    if (unityNexus.length) {
      section('Shared Foundations');
      paragraph('Principles both subjects agree on, and the common ground the comparison rests on.', {
        size: 9.4,
        color: PALETTE.muted,
        spacingAfter: 3,
      });
      unityNexus.forEach((node: any) => item(node?.title, node?.description, 0));
    }

    if (dimensions.length) {
      section('Comparison Dimensions');
      dimensions.forEach((dim: any) => {
        subHeading(dim?.name);

        const insights: Array<{ name: string; insight: string }> = Array.isArray(dim?.topicInsights) && dim.topicInsights.length
          ? dim.topicInsights.map((entry: any) => ({ name: clean(entry?.topic) || topics.a, insight: clean(entry?.insight) }))
          : [
              { name: topics.a, insight: clean(dim?.topicAInsight) },
              { name: topics.b, insight: clean(dim?.topicBInsight) },
            ];

        insights.forEach((insight, insightIndex) => {
          if (!insight.insight) return;
          const tone = insightIndex % 2 === 0 ? PALETTE.rose : PALETTE.blue;
          applyFont(7.2, 'bold', tone);
          doc.setCharSpace(0.45);
          const label = fitText(upper(insight.name), CW - 8);
          ensure(lineHeight(7.2) + lineHeight(9.8) * 2);
          doc.text(label, M + 4, y + baseline(7.2));
          doc.setCharSpace(0);
          y += lineHeight(7.2) + 1.4;
          paragraph(insight.insight, { size: 9.8, indent: 4, spacingAfter: 3 });
        });

        if (dim?.neutralSynthesis) {
          callout(dim.neutralSynthesis, { label: 'Synthesis', tone: 'accent' });
        } else {
          y += 2;
        }
      });
    }

    const horizonSections: Array<[string, string]> = [];
    if (horizon.expertVerdict) horizonSections.push(['Expert Verdict', horizon.expertVerdict]);
    if (horizon.futureEvolution) horizonSections.push(['Future Evolution', horizon.futureEvolution]);

    if (horizonSections.length || horizon.nearTerm || horizon.midTerm || horizon.longTerm) {
      section('Synthesis Horizon');
      if (horizon.expertVerdict) {
        callout(horizon.expertVerdict, { label: 'Expert verdict', tone: 'amber', italic: true, size: 10.2 });
      }
      if (horizon.futureEvolution) {
        subHeading('Future evolution', PALETTE.ink);
        paragraph(horizon.futureEvolution, { spacingAfter: 2 });
      }
      ([['Near term', horizon.nearTerm], ['Mid term', horizon.midTerm], ['Long term', horizon.longTerm]] as Array<[string, string | undefined]>)
        .filter(([, value]) => !!value)
        .forEach(([label, value]) => {
          subHeading(label, PALETTE.muted);
          paragraph(value, { spacingAfter: 1 });
        });
      if (typeof horizon.convergenceProbability === 'number') {
        callout(`Estimated convergence probability: ${horizon.convergenceProbability}%`, { tone: 'neutral' });
      }
      if (horizon.triggerEvent) {
        paragraph(`Trigger event: ${clean(horizon.triggerEvent)}`, { size: 9.6, style: 'italic', color: PALETTE.muted });
      }
    }

    const radarScores = Array.isArray(compareData.radarScores) ? compareData.radarScores : [];
    if (radarScores.length) {
      section('Scorecard');
      paragraph('Relative strength on each dimension, out of 10.', { size: 9.4, color: PALETTE.muted, spacingAfter: 3 });
      const labelWidth = CW * 0.5;
      const colWidth = (CW - labelWidth) / 2;

      ensure(11);
      doc.setFillColor(PALETTE.panel[0], PALETTE.panel[1], PALETTE.panel[2]);
      doc.rect(M, y, CW, 8, 'F');
      applyFont(7.4, 'bold', PALETTE.muted);
      doc.setCharSpace(0.4);
      doc.text('DIMENSION', M + 2, y + 5.4);
      doc.text(fitText(upper(topics.a), colWidth - 4), M + labelWidth, y + 5.4);
      doc.text(fitText(upper(topics.b), colWidth - 4), M + labelWidth + colWidth, y + 5.4);
      doc.setCharSpace(0);
      y += 8;

      radarScores.forEach((score: any, index: number) => {
        ensure(9);
        if (index % 2 === 0) {
          doc.setFillColor(252, 252, 254);
          doc.rect(M, y, CW, 9, 'F');
        }
        applyFont(9.2, 'normal', PALETTE.ink);
        doc.text(fitText(clean(score?.name) || 'Dimension', labelWidth - 4), M + 2, y + 6);
        applyFont(9.2, 'bold', PALETTE.ink);
        doc.text(String(score?.topicAScore ?? '-'), M + labelWidth, y + 6);
        doc.text(String(score?.topicBScore ?? '-'), M + labelWidth + colWidth, y + 6);
        y += 9;
        hairline(0, 0);
      });
      y += 3;

      const rationales = radarScores.filter((score: any) => clean(score?.rationale));
      if (rationales.length) {
        subHeading('Score rationale', PALETTE.muted);
        rationales.forEach((score: any) => {
          paragraph(`${clean(score.name)}: ${clean(score.rationale)}`, { size: 9.2, spacingAfter: 2 });
        });
      }
    }

    const timeline = Array.isArray(compareData.timeline) ? compareData.timeline : [];
    if (timeline.length) {
      section('Timeline');
      timeline.forEach((entry: any) => {
        const year = clean(entry?.year) || 'Milestone';
        applyFont(10, 'bold', PALETTE.accent);
        ensure(lineHeight(10) * 2);
        doc.text(year, M + 2, y + baseline(10));
        y += lineHeight(10);
        if (entry?.topicAMilestone) paragraph(`${topics.a}: ${clean(entry.topicAMilestone)}`, { size: 9.4, indent: 2, spacingAfter: 1.5 });
        if (entry?.topicBMilestone) paragraph(`${topics.b}: ${clean(entry.topicBMilestone)}`, { size: 9.4, indent: 2, spacingAfter: 1.5 });
        if (entry?.convergencePoint) {
          paragraph(`Convergence: ${clean(entry.convergencePoint)}`, {
            size: 9.2,
            style: 'italic',
            indent: 2,
            color: PALETTE.muted,
            spacingAfter: 3,
          });
        }
      });
    }

    const scenarios = Array.isArray(compareData.whatIfScenarios) ? compareData.whatIfScenarios : [];
    if (scenarios.length) {
      section('Scenarios');
      scenarios.forEach((scenario: any) => {
        item(scenario?.question, scenario?.outcome);
        const meta = [
          typeof scenario?.probability === 'number' ? `${scenario.probability}% probability` : '',
          clean(scenario?.impactDimension) ? `Affects ${clean(scenario.impactDimension)}` : '',
        ]
          .filter(Boolean)
          .join('  -  ');
        if (meta) paragraph(meta, { size: 8.6, indent: 7.5, color: PALETTE.faint, spacingAfter: 3 });
      });
    }
  };

  /* ---------- table of contents ---------- */

  const tocCapacity = Math.max(8, Math.floor((BOTTOM - TOP - 16) / 7.4));

  const drawToc = (tocStartPage: number, pageShift: number) => {
    if (!tocEntries.length || !tocPageCount) return;
    const tocTitleY = TOP + 6;
    for (let index = 0; index < tocEntries.length; index += 1) {
      const pageIndex = Math.floor(index / tocCapacity);
      const rowIndex = index % tocCapacity;
      doc.setPage(tocStartPage + pageIndex);
      const rowY = TOP + 18 + rowIndex * 7.4;

      if (rowIndex === 0) {
        microLabel('Contents', PALETTE.accent, M, tocTitleY);
        applyFont(18, 'bold', PALETTE.ink);
        doc.text('What is inside', M, tocTitleY + 10);
        doc.setDrawColor(PALETTE.hairline[0], PALETTE.hairline[1], PALETTE.hairline[2]);
        doc.setLineWidth(0.3);
        doc.line(M, tocTitleY + 14, M + CW, tocTitleY + 14);
      }

      const entry = tocEntries[index];
      applyFont(10, 'normal', PALETTE.ink);
      const title = fitText(`${index + 1}.  ${entry.title}`, CW - 18);
      doc.text(title, M, rowY);

      const number = String(entry.page + pageShift);
      applyFont(9, 'normal', PALETTE.ink);
      const numberWidth = doc.getTextWidth(number);
      doc.text(number, M + CW, rowY, { align: 'right' });

      applyFont(8, 'normal', PALETTE.hairline);
      const dotsEnd = M + CW - numberWidth - 2.5;
      let dotX = M + doc.getTextWidth(title) + 2;
      while (dotX < dotsEnd) {
        doc.text('.', dotX, rowY);
        dotX += 1.7;
      }
    }
  };

  const drawChrome = () => {
    const total = doc.getNumberOfPages();
    for (let page = 1; page <= total; page += 1) {
      doc.setPage(page);
      if (options.includeCoverPage && page === 1) continue;

      doc.setDrawColor(PALETTE.hairline[0], PALETTE.hairline[1], PALETTE.hairline[2]);
      doc.setLineWidth(0.3);
      doc.line(M, 16, M + CW, 16);

      applyFont(7.4, 'normal', PALETTE.faint);
      doc.text(fitText(upper(topicName), CW * 0.66), M, 12);
      doc.text('KNOWLEDGE PACK', M + CW, 12, { align: 'right' });

      doc.line(M, PH - 15, M + CW, PH - 15);
      applyFont(7.4, 'normal', PALETTE.faint);
      doc.text(`${options.brandName}`, M, FOOTER_Y);
      doc.link(M, FOOTER_Y - 3.4, 26, 5, { url: options.brandUrl });
      doc.text(`Page ${page} of ${total}`, M + CW, FOOTER_Y, { align: 'right' });
    }
  };

  /* ---------- page plan ---------- */

  if (options.includeCoverPage) {
    drawCover();
    doc.addPage();
    y = TOP;
  }

  // Reserve blank TOC pages (filled once content page numbers are known).
  const tocStartPage = options.includeCoverPage ? 2 : 1;
  for (let index = 0; index < tocPageCount; index += 1) {
    if (index === 0) {
      // First reserved page is already the fresh page opened above.
      continue;
    }
    doc.addPage();
  }
  if (tocPageCount > 0) {
    // Content starts after the reserved TOC pages.
    doc.addPage();
    y = TOP;
  }

  renderBody();
  drawToc(tocStartPage, tocPageCount);
  drawChrome();

  doc.setProperties({
    title: `${topicName} - Knowledge Pack`,
    subject: isCompare ? 'Comparative knowledge pack' : 'Structured knowledge pack',
    author: options.brandName,
    creator: 'MindScape',
    keywords: 'mind map, knowledge pack, study guide',
  });

  return { doc, entries };
}

/**
 * Build the Knowledge Pack PDF and return the document (call `.save()` yourself
 * when you need a preview or a custom file name).
 */
export function createKnowledgePackPdf(data: KnowledgePackSource, options?: KnowledgePackOptions): jsPDF {
  const resolved = resolveOptions(options);

  // Pass 1 measures how many pages the content needs so the contents list has
  // real page numbers; pass 2 reserves TOC pages and renders the final file.
  const first = renderPass(data, resolved, 0, []);
  let tocPageCount = 0;
  if (resolved.includeTableOfContents && first.entries.length) {
    const capacity = Math.max(8, Math.floor((first.doc.internal.pageSize.getHeight() - 27 - 20 - 16) / 7.4));
    tocPageCount = Math.ceil(first.entries.length / capacity);
  }

  const final = renderPass(data, resolved, tocPageCount, first.entries);
  return final.doc;
}

/** Build and download the Knowledge Pack in one call. */
export function downloadKnowledgePack(
  data: KnowledgePackSource,
  options?: KnowledgePackOptions,
  fileNameBase?: string
): string {
  const doc = createKnowledgePackPdf(data, options);
  const fileName = knowledgePackFileName(fileNameBase || data?.topic);
  doc.save(fileName);
  return fileName;
}
