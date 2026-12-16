import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Stored Attachments',
  description: 'Manage files and attachments stored in your MindScape workspace.',
  robots: { index: false, follow: false },
};

export default function FilesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
