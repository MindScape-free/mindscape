import type { Metadata, ResolvingMetadata } from 'next';
import { getSupabaseClient } from '@/lib/supabase-db';
import MindMapPage from './CanvasClient';
import { MindScapeCanvasTour } from '@/components/home/mindscape-canvas-tour';

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

async function loadPublicMetadata(id: string) {
  try {
    const { data, error } = await getSupabaseClient()
      .from('public_mindmaps').select('topic, summary').eq('id', id)
      .abortSignal(AbortSignal.timeout(2500)).maybeSingle();
    return error ? null : data;
  } catch {
    // Keep the page usable even when share metadata cannot be loaded.
    return null;
  }
}

export async function generateMetadata(
  { searchParams }: Props,
  _parent: ResolvingMetadata
): Promise<Metadata> {
  const params = await searchParams;
  if (params.tour === 'mindscape') {
    return {
      title: 'Explore MindScape in Canvas',
      description: 'A guided map of MindScape for first-time visitors. Try both Canvas views and a quiz without an account.',
    };
  }
  // Private map visits do not need a network lookup for public share metadata.
  // Accept only explicit public links (and the old public_ prefix).
  const publicParam = typeof params.publicMapId === 'string' ? params.publicMapId :
    typeof params.mapId === 'string' && params.mapId.startsWith('public_') ? params.mapId : '';
  const cleanPublicId = publicParam.replace(/^public_/, '');
  const topic = typeof params.topic === 'string' ? params.topic.trim() : '';
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app';

  if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(cleanPublicId)) {
    const map = await loadPublicMetadata(cleanPublicId);

    if (map) {
      const ogUrl = new URL(`${baseUrl}/api/og`);
      ogUrl.searchParams.set('topic', map.topic);

      const title = `${map.topic} | Interactive AI Mind Map`;
      const description = map.summary || `Explore the AI-generated mind map for "${map.topic}". MindScape helps you visualize and master complex information.`;

      return {
        title,
        description,
        openGraph: {
          title,
          description,
          url: `${baseUrl}/canvas?publicMapId=${cleanPublicId}`,
          images: [ogUrl.toString()],
        },
        twitter: {
          card: 'summary_large_image',
          title,
          description,
          images: [ogUrl.toString()],
        },
        alternates: {
          canonical: `${baseUrl}/canvas?publicMapId=${cleanPublicId}`,
        },
      };
    }
  }

  if (topic) {
    const title = `${topic} - Mind Map | MindScape`;
    const description = `Explore connections and learn about ${topic} with this interactive AI-powered mind map.`;
    return {
      title,
      description,
      openGraph: {
        title,
        description,
        images: ['/MindScape-Logo.png'],
      },
      alternates: {
        canonical: `${baseUrl}/canvas?topic=${encodeURIComponent(topic)}`,
      },
    };
  }

  return {
    title: 'Mind Map Canvas | MindScape',
    description: 'Transform your thoughts into structured knowledge with MindScape\'s interactive AI canvas.',
    alternates: {
      canonical: `${baseUrl}/canvas`,
    },
  };
}

export default async function Page({ searchParams }: Props) {
  const { tour, releasePreview, releaseFrom } = await searchParams;
  const galleryPreview = releasePreview === 'gallery' && (releaseFrom === 'overview' || releaseFrom === 'notes');
  return tour === 'mindscape' ? <MindScapeCanvasTour initialGalleryOpen={galleryPreview} /> : <MindMapPage />;
}
