import { Metadata } from 'next';
import AboutPage from '@/app/about/page';

export const metadata: Metadata = {
  title: 'AI Mind Map Generator - Create Knowledge Graphs Instantly | MindScape',
  description: 'Use MindScape\'s AI Mind Map Generator to transform text, PDFs, and videos into interactive visual maps. Boost your productivity and learning speed.',
  keywords: ['AI mind map generator', 'automatic mind mapping', 'AI brainstorming', 'visual knowledge graph', 'PDF mind map'],
  openGraph: {
    title: 'AI Mind Map Generator - MindScape',
    description: 'Transform your thoughts, PDFs, and videos into interactive structured knowledge graphs.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/use-cases/ai-mind-map-generator`,
  },
};

export default function AIMindMapGeneratorPage() {
  return <AboutPage />;
}
