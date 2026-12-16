import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Billing & Subscriptions',
  description: 'Manage your MindScape billing, usage plan, and invoices.',
  robots: { index: false, follow: false },
};

export default function BillingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
