const updatePath = '/changelog/smart-canvas-chat-and-live-personas';

const features = {
  tour: { path: '/canvas', query: 'tour=mindscape', section: 'canvas-tour', heading: 'First visit and Canvas tour', label: 'Try the Canvas tour' },
  sources: { path: '/', query: 'mode=sources', section: 'combine-sources', heading: 'Combine Sources', label: 'Try Combine Sources' },
  gallery: { path: '/canvas', query: 'tour=mindscape', section: 'canvas-and-library-images', heading: 'Images in Canvas and Library', label: 'Try the sample gallery' },
  guest: { path: '/library', query: '', section: 'free-starter-maps', heading: 'Starter maps', label: 'Open Library' },
  login: { path: '/login', query: '', section: 'home-help-and-navigation', heading: 'Home, help, and navigation', label: 'See the new sign-in page' },
} as const;

export const RELEASE_PREVIEWS = features;
export type ReleasePreviewKey = keyof typeof features;
type ReleaseSource = 'overview' | 'notes';

export function releasePreviewHref(feature: ReleasePreviewKey, source: ReleaseSource) {
  const { path, query } = features[feature];
  const params = new URLSearchParams(query);
  params.set('releasePreview', feature);
  params.set('releaseFrom', source);
  return `${path}?${params.toString()}`;
}

export function releasePreviewReturn(path: string, preview: string | null, from: string | null) {
  if (!preview || !Object.hasOwn(features, preview) || (from !== 'overview' && from !== 'notes')) return null;
  const feature = features[preview as ReleasePreviewKey];
  if (feature.path !== path) return null;
  return from === 'overview' ? '/changelog#latest-update' : `${updatePath}#${feature.section}`;
}
