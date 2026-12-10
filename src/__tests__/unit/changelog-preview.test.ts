import { RELEASE_PREVIEWS, releasePreviewHref, releasePreviewReturn, type ReleasePreviewKey } from '@/lib/changelog-preview';
import { UNRELEASED_UPDATE } from '@/lib/changelog-data';

describe('release preview links', () => {
  it.each(Object.keys(RELEASE_PREVIEWS) as ReleasePreviewKey[])('returns from %s to the original release section', (key) => {
    for (const source of ['overview', 'notes'] as const) {
      const url = new URL(releasePreviewHref(key, source), 'https://example.test');
      const result = releasePreviewReturn(url.pathname, url.searchParams.get('releasePreview'), url.searchParams.get('releaseFrom'));
      expect(result).toBe(source === 'overview' ? '/changelog#latest-update' : `/changelog/${UNRELEASED_UPDATE.slug}#${RELEASE_PREVIEWS[key].section}`);
      expect(UNRELEASED_UPDATE.content).toContain(`## ${RELEASE_PREVIEWS[key].heading}`);
    }
  });

  it('adds no return link to normal visits, mismatched pages, or invalid link context', () => {
    expect(releasePreviewReturn('/login', null, null)).toBeNull();
    expect(releasePreviewReturn('/login', 'gallery', 'notes')).toBeNull();
    expect(releasePreviewReturn('/', 'toString', 'notes')).toBeNull();
    expect(releasePreviewReturn('/', 'compare', '//example.test')).toBeNull();
  });
});
