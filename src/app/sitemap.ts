import { MetadataRoute } from 'next';
import { getSupabaseClient } from '@/lib/supabase-db';
import { CHANGELOG_DATA } from '@/lib/changelog-data';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app';
  const supabase = getSupabaseClient();

  // Public static routes (exclude auth-gated /library)
  const staticRoutes: MetadataRoute.Sitemap = [
    { path: '', priority: 1, changeFrequency: 'weekly' as const },
    { path: '/demo', priority: 0.9, changeFrequency: 'monthly' as const },
    { path: '/community', priority: 0.85, changeFrequency: 'daily' as const },
    { path: '/faq', priority: 0.8, changeFrequency: 'monthly' as const },
    { path: '/changelog', priority: 0.8, changeFrequency: 'weekly' as const },
    { path: '/feedback', priority: 0.6, changeFrequency: 'monthly' as const },
    { path: '/privacy', priority: 0.4, changeFrequency: 'yearly' as const },
    { path: '/use-cases/ai-mind-map-generator', priority: 0.9, changeFrequency: 'monthly' as const },
    { path: '/use-cases/visual-learning-tool', priority: 0.85, changeFrequency: 'monthly' as const },
    { path: '/use-cases/pdf-to-mind-map', priority: 0.9, changeFrequency: 'monthly' as const },
    { path: '/use-cases/youtube-to-mind-map', priority: 0.9, changeFrequency: 'monthly' as const },
    { path: '/use-cases/study-notes-mind-map', priority: 0.9, changeFrequency: 'monthly' as const },
  ].map(({ path, priority, changeFrequency }) => ({
    url: `${baseUrl}${path}`,
    changeFrequency,
    priority,
  }));

  const changelogRoutes: MetadataRoute.Sitemap = CHANGELOG_DATA.map((entry) => {
    const parsedDate = Date.parse(entry.date);
    return {
      url: `${baseUrl}/changelog/${entry.slug}`,
      ...(Number.isNaN(parsedDate) ? {} : { lastModified: new Date(parsedDate) }),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    };
  });

  // Dynamic routes (Public Maps)
  try {
    const { data: publicMaps } = await supabase
      .from('public_mindmaps')
      .select('id, updated_at')
      .order('updated_at', { ascending: false })
      .limit(100); // Index the top 100 most recent public maps

    if (publicMaps) {
      const mapRoutes: MetadataRoute.Sitemap = publicMaps.map((map) => ({
        url: `${baseUrl}/canvas?publicMapId=${map.id}`,
        lastModified: new Date(map.updated_at),
        changeFrequency: 'weekly' as const,
        priority: 0.6,
      }));
      return [...staticRoutes, ...changelogRoutes, ...mapRoutes];
    }
  } catch (error) {
    console.error('Error generating sitemap for public maps:', error);
  }

  return [...staticRoutes, ...changelogRoutes];
}
