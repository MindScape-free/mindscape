'use client';

import { GitBranchPlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { isUUIDv4 } from '@/lib/node-identity';
import type { LegacyNodeSelection, NodeEditOperation, NodeEditPreview } from '@/lib/node-edits';
import { cn } from '@/lib/utils';
import { CanvasActionIcon, CanvasActionLabel } from './canvas-action-icons';

export type OpenNodeEdit = (id: string, operation: NodeEditOperation) => void;
export type PendingNodeEdit = { mapId: string; nodeId: string; operation: NodeEditOperation; legacy?: LegacyNodeSelection };

const titleFor: Record<NodeEditOperation, string> = {
  delete: 'Delete node', regenerate: 'Regenerate node', extend: 'Generate more nodes',
};

export function NodeEditMenu({ nodeId, extend, onEdit, className }: {
  nodeId?: string; extend?: boolean; onEdit?: OpenNodeEdit; className?: string;
}) {
  if (!onEdit || !nodeId || !isUUIDv4(nodeId)) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={CanvasActionLabel.EditNode} title={CanvasActionLabel.EditNode}
          className={cn('size-8 shrink-0 rounded-xl border border-white/[0.08] bg-white/5 text-zinc-300 hover:border-violet-400/30 hover:bg-violet-500/15 hover:text-violet-100 data-[state=open]:border-violet-400/30 data-[state=open]:bg-violet-500/15 data-[state=open]:text-violet-100', className)}
          onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
          <CanvasActionIcon.EditNode aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="z-[210] min-w-48" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
        {extend && <DropdownMenuItem className="min-h-10" onSelect={() => onEdit(nodeId, 'extend')}>
          <GitBranchPlus aria-hidden="true" /> {titleFor.extend}
        </DropdownMenuItem>}
        <DropdownMenuItem className="min-h-10" onSelect={() => onEdit(nodeId, 'regenerate')}>
          <RefreshCw aria-hidden="true" /> {titleFor.regenerate}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-10 text-red-400" onSelect={() => onEdit(nodeId, 'delete')}>
          <Trash2 aria-hidden="true" /> {titleFor.delete}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function NodeEditDialog({ request, onClose, onConfirm, previewEdit }: {
  request: PendingNodeEdit;
  previewEdit: (request: PendingNodeEdit) => Promise<{ preview?: NodeEditPreview; error?: string }>;
  onClose: () => void;
  onConfirm: (request: PendingNodeEdit, preview: NodeEditPreview, deleteLinked: boolean) => Promise<string | undefined>;
}) {
  const [preview, setPreview] = useState<NodeEditPreview>();
  const [deleteLinked, setDeleteLinked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    void previewEdit(request).then(result => {
      if (cancelled) return;
      setPreview(result.preview);
      setError(result.error);
      setLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setError('Could not check this node. Close this dialog and try again.');
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [request, previewEdit]);

  const confirm = async () => {
    if (!preview || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const failure = await onConfirm(request, preview, deleteLinked);
      if (failure) setError(failure);
      else onClose();
    } catch {
      setError('Could not confirm the edit. Reload the map before trying again.');
    } finally {
      setBusy(false);
    }
  };

  const blocked = !loading && !preview;
  const removing = request.operation === 'delete';
  const extending = request.operation === 'extend';
  const affectsSubMaps = !!preview && !extending && (preview.linked.length > 0 || preview.uncertain);
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[min(90dvh,44rem)] w-[calc(100%_-_1.5rem)] overflow-y-auto rounded-2xl p-4 sm:p-6"
        showCloseButton={false}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busy) event.preventDefault(); }}>
        <DialogHeader className="text-left">
          <DialogTitle>{blocked ? "Node editing unavailable" : titleFor[request.operation]}</DialogTitle>
          <DialogDescription>
            {preview ? <><span className="font-medium text-foreground">{preview.name}</span> · {preview.kind}</> : blocked ? 'Nothing was changed.' : 'Check what will change before you confirm.'}
          </DialogDescription>
        </DialogHeader>
        {loading && <p role="status" className="flex gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Checking the node…</p>}
        {!!preview && <p className="text-sm text-muted-foreground">
          {extending ? 'Add new children here. Existing nodes and sub-maps stay as they are.'
            : removing
              ? preview.descendantNodes ? `This also removes ${preview.descendantNodes} child nodes from the map.` : 'This removes the selected node from your map.'
              : preview.descendantNodes ? 'Replace the selected node’s content and its child nodes. Other branches stay as they are.' : 'Replace this node’s content. Other nodes stay as they are.'}
        </p>}
        {affectsSubMaps && (
          <fieldset disabled={busy} className="space-y-2 rounded-xl border border-white/10 p-3">
            <legend className="px-1 text-sm font-semibold">Linked sub-maps{preview.linked.length ? ` (${preview.linked.length})` : ''}</legend>
            {preview.linked.length > 0 && <ul className="max-h-24 list-disc space-y-0.5 overflow-y-auto pl-4 text-sm text-muted-foreground">
              {preview.linked.map(map => <li key={map.id}>{map.title}</li>)}
            </ul>}
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input className="accent-violet-500" type="radio" name="linked-node-map-choice" checked={!deleteLinked} onChange={() => setDeleteLinked(false)} />
              Keep in Nested Maps
            </label>
            {!preview.uncertain && preview.linked.length > 0 && <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-red-300">
              <input className="accent-red-500" type="radio" name="linked-node-map-choice" checked={deleteLinked} onChange={() => setDeleteLinked(true)} />
              Delete these sub-maps too
            </label>}
            {preview.uncertain && <p className="text-xs text-muted-foreground">Some older links are ambiguous. They will stay in Nested Maps.</p>}
          </fieldset>
        )}
        {busy && <p role="status" className="text-sm text-muted-foreground">{removing ? 'Saving changes…' : 'Generating and saving…'}</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{blocked ? "Close" : "Cancel"}</Button>
          {!blocked && <Button type="button" variant={removing || deleteLinked ? 'destructive' : 'default'} disabled={!preview || busy} onClick={() => void confirm()}>
            {busy ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : titleFor[request.operation]}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
