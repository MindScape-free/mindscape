import { Metadata } from 'next';
import { ChangelogClient } from './ChangelogClient';

export const metadata: Metadata = {
  title: 'Product Updates & Changelog - MindScape',
  description: 'Explore the latest features, enhancements, model updates, performance fixes, and release notes for MindScape AI knowledge mapping.',
  keywords: ['MindScape Changelog', 'MindScape Updates', 'AI Features', 'Release Notes'],
  openGraph: {
    title: 'MindScape Product Updates & Release Notes',
    description: 'Track every improvement, feature release, and architectural upgrade in MindScape.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/changelog`,
  },
};

export default function ChangelogPage() {
  return <ChangelogClient />;
}
