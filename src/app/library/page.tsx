import { Metadata } from 'next';
import { LibraryClient } from './LibraryClient';

export const metadata: Metadata = {
  title: 'My Mind Maps & Knowledge Library | MindScape',
  description: 'Manage, search, organize, export, and publish your personal collection of AI-generated mind maps and knowledge graphs.',
  keywords: ['MindScape Library', 'Saved Mind Maps', 'Knowledge Management', 'AI Mind Map Collection'],
  openGraph: {
    title: 'MindScape Personal Library',
    description: 'Access your full collection of interactive mind maps, PDF exports, and AI study resources.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/library`,
  },
};

export default function LibraryPage() {
  return <LibraryClient />;
}
