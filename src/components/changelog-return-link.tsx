'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { releasePreviewReturn } from '@/lib/changelog-preview';

export function ChangelogReturnLink({ insideDialog = false }: { insideDialog?: boolean }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const href = releasePreviewReturn(pathname, search.get('releasePreview'), search.get('releaseFrom'));
  if (!href) return null;

  const link = (
    <Link href={href} className="inline-flex min-h-11 w-fit items-center gap-2 rounded-md px-2 text-sm font-semibold text-violet-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:text-violet-200">
      <ArrowLeft aria-hidden="true" className="size-4" />
      Back to changelog
    </Link>
  );

  if (insideDialog) return link;

  return (
    <nav aria-label="Return to release notes" className="border-b border-primary/15 bg-primary/5">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 sm:px-6">
        {link}
        <span className="hidden text-xs text-muted-foreground sm:inline">Preview from release notes</span>
      </div>
    </nav>
  );
}
