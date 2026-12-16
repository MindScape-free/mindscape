import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Profile & Settings',
  description: 'Manage your MindScape profile, AI Lab provider keys, preferences, and security settings.',
  robots: { index: false, follow: false },
};

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
