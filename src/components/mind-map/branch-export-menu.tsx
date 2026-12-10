'use client';

import { useRef, useState } from 'react';
import { Download, FileText, ImageIcon, LoaderCircle, Presentation } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { BranchExportFormat } from '@/lib/branch-export';
import type { BranchExportNode } from '@/lib/branch-export-layout';
import styles from './branch-view.module.css';

const FORMATS = [
    { id: 'pdf', label: 'PDF (.pdf)', icon: FileText },
    { id: 'png', label: 'PNG (.png)', icon: ImageIcon },
    { id: 'pptx', label: 'PowerPoint (.pptx)', icon: Presentation },
] as const;

export function BranchExportMenu({ nodes }: { nodes: readonly BranchExportNode[] }) {
    const working = useRef(false);
    const [busy, setBusy] = useState(false);

    async function startExport(format: BranchExportFormat) {
        if (working.current) return;
        working.current = true;
        setBusy(true);
        // Copy only the graph fields. Notes, insights, and other map content cannot enter the file.
        const snapshot = nodes.map(({ id, parentId, label, tone }) => ({ id, parentId, label, tone }));
        try {
            const { downloadBranchExport } = await import('@/lib/branch-export');
            await downloadBranchExport(snapshot, format);
        } catch (error) {
            toast({
                variant: 'destructive', title: 'Could not download branches',
                description: error instanceof Error ? error.message : 'Try again or choose another file format.',
            });
        } finally {
            working.current = false;
            setBusy(false);
        }
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button type="button" className={cn(styles.control, styles.exportControl)} aria-label={busy ? 'Preparing file' : 'Download branches'} disabled={busy} aria-busy={busy}>
                    {busy ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <Download aria-hidden="true" />}
                    <span className={styles.wideLabel}>{busy ? 'Preparing file' : 'Download branches'}</span>
                    <span className={styles.shortLabel} aria-hidden="true">{busy ? 'Preparing' : 'Download'}</span>
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>Download branches</DropdownMenuLabel>
                <p className="px-2 pb-2 text-xs text-muted-foreground">Visible branches only. No card details.</p>
                <DropdownMenuSeparator />
                {FORMATS.map(({ id, label, icon: Icon }) => (
                    <DropdownMenuItem key={id} onSelect={() => void startExport(id)}>
                        <Icon aria-hidden="true" /> {label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
