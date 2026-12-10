'use client';

import type { ComponentProps } from 'react';
import { DropdownMenu } from '@/components/ui/dropdown-menu';

export function MapActionsMenu(props: Omit<ComponentProps<typeof DropdownMenu>, 'modal'>) {
  // Actions can open a modal dialog. Only that dialog should lock the page.
  return <DropdownMenu {...props} modal={false} />;
}
