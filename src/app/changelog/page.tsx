import type { Metadata } from 'next';
import { ChangelogIndex } from './ChangelogClient';

const description = 'Read MindScape release notes, including changes in development and the archive of earlier versions.';

export const metadata: Metadata = {
  title: 'MindScape Changelog',
  description,
  openGraph: { title: 'MindScape Changelog', description, images: ['/MindScape-Logo.png'] },
  alternates: { canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/changelog` },
};

export default function ChangelogPage() {
  return <ChangelogIndex />;
}
