'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Loader2, LockKeyhole, Search, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CanvasActionIcon } from '@/components/mind-map/canvas-action-icons';
import { cn } from '@/lib/utils';
import { layoutNestedMaps } from '@/lib/nested-maps-layout';
import { NestedMapsGraph } from '@/components/mind-map/nested-maps-graph';
import type { resolveNestedMaps } from '@/lib/nested-maps-group';
import type { MindMapData, NestedExpansionItem } from '@/types/mind-map';

type MapGroup = ReturnType<typeof resolveNestedMaps>;
interface NestedMapsDialogProps {
    isOpen: boolean;
    onClose: () => void;
    group: MapGroup;
    onOpenMap?: (mapData: MindMapData | null, id: string) => void;
    onExplainInChat?: (message: string) => void;
    onDelete?: (id: string) => void | Promise<void>;
    onBackToMap?: () => void;
    isGlobalBusy?: boolean;
    hierarchyLoading?: boolean;
    onRetryHierarchy?: () => void;
}

const LOCAL_ROOT = '__nested_maps_local_root__';

export function NestedMapsDialog({
    isOpen, onClose, group, onOpenMap, onExplainInChat, onDelete, onBackToMap,
    isGlobalBusy = false, hierarchyLoading = false, onRetryHierarchy,
}: NestedMapsDialogProps) {
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string>();
    const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
    const [confirmDeleteId, setConfirmDeleteId] = useState<string>();
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string>();
    const scrollBody = useRef<HTMLDivElement>(null);
    const actionCard = useRef<HTMLDivElement>(null);
    const pendingReveal = useRef<number | null>(null);
    useEffect(() => () => {
        if (pendingReveal.current !== null) cancelAnimationFrame(pendingReveal.current);
    }, []);
    const deleteLock = useRef(false);
    const deleteButton = useRef<HTMLButtonElement>(null);
    const { main, entries, activeId, mainKnown } = group;
    const rootKey = main.id ?? LOCAL_ROOT;
    const query = search.trim().toLowerCase();
    const { byId, children, matches, visible } = useMemo(() => {
        const byId = new Map(entries.map(item => [item.id, item]));
        const children = new Map<string, NestedExpansionItem[]>();
        for (const item of entries) {
            const parentId = item.parentMapId && byId.has(item.parentMapId) ? item.parentMapId : rootKey;
            const siblings = children.get(parentId) ?? [];
            siblings.push(item);
            children.set(parentId, siblings);
        }
        const matches = new Set<string>();
        const visible = new Set<string>();
        if (query) for (const item of entries) {
            if (!item.topic.toLowerCase().includes(query) && !item.parentName.toLowerCase().includes(query)) continue;
            matches.add(item.id);
            let ancestor: NestedExpansionItem | undefined = item;
            while (ancestor && !visible.has(ancestor.id)) {
                visible.add(ancestor.id);
                ancestor = byId.get(ancestor.parentMapId ?? '');
            }
        }
        return { byId, children, matches, visible };
    }, [entries, rootKey, query]);
    const parentKey = (item: NestedExpansionItem) => item.parentMapId && byId.has(item.parentMapId) ? item.parentMapId : rootKey;
    const currentKey = activeId ?? rootKey;
    const graph = useMemo(() => layoutNestedMaps(rootKey, children, collapsed, query ? visible : undefined), [rootKey, children, collapsed, query, visible]);
    const selection = selectedId && graph.byId.has(selectedId) ? selectedId : undefined;
    const inspected = selection ?? (graph.byId.has(currentKey) ? currentKey : rootKey);
    const activePath = new Set(selection ? pathTo(selection).map(item => item.id) : []);

    function pathTo(id: string) {
        const path: Array<{ id: string; topic: string }> = [];
        const visited = new Set<string>();
        let item = byId.get(id);
        while (item && !visited.has(item.id)) {
            visited.add(item.id);
            path.unshift({ id: item.id, topic: item.topic });
            item = byId.get(parentKey(item));
        }
        return [{ id: rootKey, topic: main.topic }, ...path];
    }
    function resetConfirmation() {
        setConfirmDeleteId(undefined);
        setDeleteError(undefined);
    }
    function close() {
        if (deleteLock.current) return;
        if (pendingReveal.current !== null) {
            cancelAnimationFrame(pendingReveal.current);
            pendingReveal.current = null;
        }
        resetConfirmation();
        setSearch('');
        setSelectedId(undefined);
        setCollapsed(new Set());
        onClose();
    }
    function open(data: MindMapData | null, id?: string) {
        if (!id || !onOpenMap || isGlobalBusy || id === activeId || deleteLock.current) return;
        close();
        onOpenMap(data, id);
    }
    function select(id: string) {
        if (deleteLock.current) return;
        resetConfirmation();
        setSelectedId(id);
        if (pendingReveal.current !== null) cancelAnimationFrame(pendingReveal.current);
        pendingReveal.current = null;
        if (window.matchMedia?.('(min-width: 64rem)')?.matches !== false) return;
        pendingReveal.current = requestAnimationFrame(() => {
            pendingReveal.current = null;
            const body = scrollBody.current;
            const card = actionCard.current;
            if (!body || !card || window.matchMedia('(min-width: 64rem)').matches) return;
            const top = body.scrollTop + card.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
            body.scrollTo?.({
                top: Math.max(0, top),
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            });
        });
    }
    async function confirmDelete(item: NestedExpansionItem) {
        if (!onDelete || deleteLock.current || confirmDeleteId !== item.id || hierarchyLoading || onRetryHierarchy ||
            isGlobalBusy || item.status === 'generating' || children.get(item.id)?.length) return;
        deleteLock.current = true;
        setDeleting(true);
        setDeleteError(undefined);
        let deleted = false;
        try {
            await onDelete(item.id);
            deleted = true;
        } catch (error) {
            setDeleteError(error instanceof Error ? error.message : 'Could not delete this sub-map. Please try again.');
        } finally {
            deleteLock.current = false;
            setDeleting(false);
        }
        if (!deleted) return;
        resetConfirmation();
        if (item.id === currentKey) close();
        else setSelectedId(undefined);
    }
    function toggle(id: string) {
        if (deleteLock.current) return;
        resetConfirmation();
        setCollapsed(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }
    function renderSelected(id: string, item?: NestedExpansionItem) {
        const path = pathTo(id);
        const parent = item ? path.at(-2) : undefined;
        const descendants = children.get(id) ?? [];
        const busy = deleting || isGlobalBusy || item?.status === 'generating';
        const canOpen = !!onOpenMap && !!(item?.id ?? main.id) && id !== currentKey && item?.status !== 'failed';
        const showDelete = !!item && !!onDelete && !!main.id;
        const childCount = descendants.length;
        const confirming = confirmDeleteId === id;
        const deleteUnavailable = hierarchyLoading || !!onRetryHierarchy;
        const actionClass = "h-auto min-h-10 w-full justify-start gap-2.5 px-3 py-2 text-left whitespace-normal";
        return (
            <div ref={actionCard} role="region" aria-label={'Actions for ' + (item?.topic ?? main.topic)}
                aria-busy={deleting} className={cn("min-w-0 space-y-4 rounded-2xl border border-border bg-card/85 p-3 shadow-sm sm:p-4", !selection && "hidden lg:block")}>
                <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{item ? 'Level ' + item.depth : 'Main map'}</p>
                    <h3 className="break-words text-base font-semibold">{item?.topic ?? main.topic}</h3>
                    {id === currentKey && <span className="inline-block text-xs font-semibold text-emerald-500 dark:text-emerald-400">Current</span>}
                </div>
                <div className="grid min-w-0 gap-2">
                    {id === currentKey && <Button size="sm" disabled={deleting} className={actionClass} onClick={close}>
                        <ArrowLeft className="size-4 shrink-0" aria-hidden /> <span>Back to Canvas</span>
                    </Button>}
                    {canOpen && <Button size="sm" disabled={busy} className={actionClass} onClick={() => open(item?.fullData ?? (item ? null : main.fullData ?? null), item?.id ?? main.id)}>
                        <CanvasActionIcon.OpenSubMap className="size-4 shrink-0" aria-hidden /><span className="flex-1">Open map</span><ChevronRight className="size-4 shrink-0 opacity-70" aria-hidden />
                    </Button>}
                    {item && parent && onExplainInChat && <Button size="sm" variant="outline" disabled={busy} className={actionClass + " text-muted-foreground hover:text-foreground"}
                        onClick={() => { close(); onExplainInChat('Explain how the sub-map "' + item.topic + '" connects to its parent map "' + parent.topic + '" in the "' + main.topic + '" map family.'); }}>
                        <CanvasActionIcon.Explain className="size-4 shrink-0 text-violet-400" aria-hidden /><span>Explain connection</span>
                    </Button>}
                </div>
                {showDelete && item && <div className="border-t border-border pt-3">
                    {childCount > 0 ? (
                        <div className="flex gap-2.5 rounded-xl border border-border bg-background/35 px-3 py-2.5 text-xs leading-relaxed">
                            <LockKeyhole className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                            <div><p className="font-semibold text-foreground">Sub-maps still attached</p>
                                <p className="mt-0.5 text-muted-foreground">Remove {childCount === 1 ? "the 1 sub-map" : "all " + childCount + " sub-maps"} below this map before deleting it.</p></div>
                        </div>
                    ) : deleteUnavailable ? (
                        <p role="status" className="text-xs text-muted-foreground">{hierarchyLoading ? "Checking for sub-maps…" : "Reload the map family before deleting."}</p>
                    ) : confirming ? (
                        <section aria-label="Confirm sub-map deletion" className="space-y-2.5 rounded-xl border border-red-500/25 bg-red-500/[0.06] p-3">
                            <div className="flex items-start gap-2.5">
                                <Trash2 className="mt-0.5 size-4 shrink-0 text-red-500 dark:text-red-300" aria-hidden />
                                <div className="min-w-0"><h4 className="text-sm font-semibold">Delete this sub-map?</h4>
                                <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground"><strong className="font-medium text-foreground">{item.topic}</strong> will be permanently deleted. Other maps will not be deleted.</p></div>
                            </div>
                            {deleteError && <p role="alert" className="text-xs leading-relaxed text-red-600 dark:text-red-300">{deleteError}</p>}
                            {deleting && <p role="status" className="text-xs text-muted-foreground">Deleting sub-map…</p>}
                            <div className="flex flex-wrap gap-2">
                                <Button type="button" variant="outline" size="sm" autoFocus disabled={deleting} onClick={() => { resetConfirmation(); requestAnimationFrame(() => deleteButton.current?.focus()); }}>Cancel</Button>
                                <Button type="button" variant="destructive" size="sm" disabled={busy} className="gap-2" onClick={() => void confirmDelete(item)}>
                                    {deleting && <Loader2 className="size-4 animate-spin" aria-hidden />} Delete permanently
                                </Button>
                            </div>
                        </section>
                    ) : <Button ref={deleteButton} type="button" size="sm" variant="outline" disabled={busy}
                        className={actionClass + " border-red-500/20 bg-red-500/[0.04] text-red-600 hover:border-red-500/35 hover:bg-red-500/10 hover:text-red-700 dark:text-red-300 dark:hover:text-red-200"}
                        onClick={() => setConfirmDeleteId(id)}><Trash2 className="size-4 shrink-0" aria-hidden /><span>Delete sub-map</span></Button>}
                </div>}
            </div>
        );
    }

    const loading = hierarchyLoading && !entries.length;
    return (
        <Dialog open={isOpen} onOpenChange={value => { if (!value) close(); }}>
            <DialogContent className="flex max-h-[min(88dvh,48rem)] w-[calc(100%-1rem)] max-w-6xl flex-col gap-0 overflow-hidden rounded-2xl border-border bg-card p-0 shadow-2xl">
                <DialogHeader className="shrink-0 border-b border-primary/15 bg-gradient-to-br from-primary/10 to-card p-4 pr-12 text-left sm:p-5 sm:pr-14">
                    <div className="flex items-start gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
                            <CanvasActionIcon.NestedMaps className="size-5" aria-hidden />
                        </span>
                        <div>
                            <DialogTitle>Nested Maps</DialogTitle>
                            <DialogDescription className="mt-1">Select a map to see its actions. The highlighted line shows how it connects to the main map.</DialogDescription>
                        </div>
                    </div>
                </DialogHeader>
                <div ref={scrollBody} className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-5">
                    {entries.length > 0 && mainKnown && <div className="flex flex-wrap items-center gap-2">
                        <label className="relative min-w-[12rem] flex-1">
                            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
                            <input type="search" aria-label="Search sub-maps" placeholder="Find a map or parent…" value={search}
                                disabled={deleting} onChange={event => { resetConfirmation(); setSearch(event.target.value); }} className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-10 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden" />
                            {search && <button type="button" aria-label="Clear search" className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-lg hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring" disabled={deleting} onClick={() => { resetConfirmation(); setSearch(''); }}><X className="size-4" aria-hidden /></button>}
                        </label>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1.5 text-xs text-muted-foreground">
                            <Check className="size-3.5 text-primary" aria-hidden /> {entries.length} {entries.length === 1 ? 'sub-map' : 'sub-maps'}
                        </span>
                    </div>}
                    {loading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> Loading sub-maps.</p>}
                    {onRetryHierarchy && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3">
                        <p role="status" className="text-sm text-muted-foreground">Saved sub-maps couldn&apos;t be loaded.</p>
                        <Button variant="outline" size="sm" onClick={onRetryHierarchy}>Retry loading sub-maps</Button>
                    </div>}
                    {mainKnown && <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
                        <NestedMapsGraph graph={graph} title={main.topic} selected={selection} active={currentKey}
                            path={activePath} collapsed={collapsed} searching={!!query}
                            onSelect={select} onToggle={toggle} />
                        {renderSelected(inspected, byId.get(inspected))}
                    </div>}
                    {!mainKnown && <div className="rounded-xl border border-border p-3">
                        <p className="text-xs text-muted-foreground">Map you&apos;re viewing</p><p className="break-words font-semibold">{main.topic}</p>
                    </div>}
                    {!loading && !onRetryHierarchy && !entries.length && (
                        <div className="rounded-xl border border-dashed border-border p-4 text-sm">
                            <h3 className="font-semibold">{mainKnown ? 'No sub-maps yet' : 'Main map unavailable'}</h3>
                            <p className="mt-1 text-muted-foreground">{mainKnown ? 'Choose Generate sub-map on a supported card to start a branch.' : 'This map’s parent could not be loaded.'}</p>
                            {onBackToMap && <Button variant="outline" size="sm" className="mt-3" onClick={() => { close(); onBackToMap(); }}>Back to map</Button>}
                        </div>
                    )}
                    {query && matches.size === 0 && <p role="status" className="px-2 text-sm text-muted-foreground">No sub-maps match this search.</p>}
                </div>
            </DialogContent>
        </Dialog>
    );
}
