/** Only the saved map's viewable structure and metadata belong in a share link. */
type SavedShareRow = {
  topic?: unknown;
  summary?: unknown;
  mode?: unknown;
  depth?: unknown;
  ai_persona?: unknown;
  node_count?: unknown;
  thumbnail_url?: unknown;
  source_file_type?: unknown;
  source_url?: unknown;
  search_sources?: unknown;
  search_timestamp?: unknown;
  content?: unknown;
};

const structureFields = [
  'subTopics', 'compareData', 'nodes', 'edges', 'explanations', 'nestedExpansions',
  'icon', 'thought', 'videoSourceCoverage', 'videoId', 'savedImages', 'searchImages',
  'enrichments', 'confidenceRatings', 'quizAnswers',
] as const;

// Legacy maps and nested expansion snapshots may still embed raw source files.
const privateSourceFields = new Set([
  'sourceFileContent', 'sourceFile2Content', 'originalPdfFileContent',
  'originalPdf2FileContent', 'pdfContext', 'source_file_content',
  'source_file2_content', 'original_pdf_file_content', 'original_pdf2_file_content',
  'pdf_context', 'raw_content',
]);

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function mapMode(value: unknown) {
  return value === 'single' || value === 'multi' || value === 'compare' ? value : undefined;
}

function mapDepth(value: unknown) {
  if (value === 'low' || value === 'quick') return 'low';
  if (value === 'medium' || value === 'balanced') return 'medium';
  if (value === 'deep' || value === 'detailed') return 'deep';
  return undefined;
}

export function buildSharedMapSnapshot(row: SavedShareRow): Record<string, unknown> | null {
  const content = record(row.content);
  if (!content) return null;

  const compare = record(content.compareData);
  const hasCompareShape = Boolean(compare && (
    Array.isArray(compare.unityNexus) || Array.isArray(compare.dimensions)
  ));
  const storedMode = mapMode(row.mode);
  const legacyMode = mapMode(content.mode);
  // Some older comparison rows were written with the default single mode.
  const isLegacyCompare = hasCompareShape && storedMode !== 'multi' &&
    (legacyMode === 'compare' || (!storedMode && !legacyMode) ||
      (!Array.isArray(content.subTopics) || content.subTopics.length === 0));
  const mode = isLegacyCompare ? 'compare' : storedMode ?? legacyMode ?? 'single';
  if (mode === 'compare' ? !hasCompareShape : !Array.isArray(content.subTopics) && !Array.isArray(content.nodes)) {
    return null;
  }

  const topic = text(row.topic) || text(content.topic) || text(record(compare?.root)?.title) || text(content.shortTitle);
  if (!topic) return null;

  const structure = Object.fromEntries(
    structureFields.filter(field => Object.hasOwn(content, field)).map(field => [field, content[field]])
  );
  const snapshot = {
    ...structure,
    topic,
    summary: text(row.summary) ?? text(content.summary),
    mode,
    depth: mapDepth(row.depth) ?? mapDepth(content.depth) ?? 'medium',
    aiPersona: text(row.ai_persona) ?? text(content.aiPersona),
    shortTitle: text(content.shortTitle) ?? topic,
    thumbnailUrl: text(row.thumbnail_url) ?? text(content.thumbnailUrl),
    sourceFileType: text(row.source_file_type) ?? text(content.sourceFileType),
    sourceUrl: text(row.source_url) ?? text(content.sourceUrl),
    searchSources: row.search_sources ?? content.searchSources,
    searchTimestamp: text(row.search_timestamp) ?? text(content.searchTimestamp),
    summaryAudioUrl: text(content.summaryAudioUrl),
    nodeCount: typeof row.node_count === 'number' && Number.isFinite(row.node_count)
      ? row.node_count : content.nodeCount,
    isShared: true,
    isPublic: false,
  };
  return JSON.parse(JSON.stringify(snapshot, (key, value) =>
    privateSourceFields.has(key) ? undefined : value
  )) as Record<string, unknown>;
}
