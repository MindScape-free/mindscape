'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronRight, LocateFixed, Minus, Plus, Scan } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CanvasActionIcon } from './canvas-action-icons';
import { cn } from '@/lib/utils';
import { layoutNestedMaps, nestedMapConnector } from '@/lib/nested-maps-layout';
import styles from './branch-view.module.css';

interface Props {
    graph: ReturnType<typeof layoutNestedMaps>;
    title: string;
    selected?: string;
    active: string;
    path: ReadonlySet<string>;
    collapsed: ReadonlySet<string>;
    searching: boolean;
    onSelect: (id: string) => void;
    onToggle: (id: string) => void;
}

const boundZoom = (value: number) => Math.max(0.22, Math.min(1.25, value));

export function NestedMapsGraph({ graph, title, selected, active, path, collapsed, searching, onSelect, onToggle }: Props) {
    const pane = useRef<HTMLDivElement>(null);
    const manualZoom = useRef(false);
    const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
    const [zoom, setZoom] = useState(1);

    function fit(explicit: boolean) {
        const el = pane.current;
        if (!el?.clientWidth || !el.clientHeight) return;
        const ratio = Math.min(1, (el.clientWidth - 14) / graph.width, (el.clientHeight - 14) / graph.height);
        setZoom(explicit ? boundZoom(ratio) : Math.max(0.67, ratio));
        el.scrollLeft = 0;
        el.scrollTop = 0;
    }

    useLayoutEffect(() => {
        const el = pane.current;
        if (!el) return;
        if (!manualZoom.current) fit(false);
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => { if (!manualZoom.current) fit(false); });
        observer.observe(el);
        return () => observer.disconnect();
        // Recompute against the latest visible geometry without resetting a manual zoom.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph.width, graph.height]);

    function centerCurrent() {
        const el = pane.current;
        const current = graph.byId.get(active);
        if (!el || !current) return;
        el.scrollLeft = (current.x + current.w / 2) * zoom - el.clientWidth / 2;
        el.scrollTop = current.y * zoom - el.clientHeight / 2;
    }

    function changeZoom(delta: number) {
        manualZoom.current = true;
        setZoom(value => boundZoom(value + delta));
    }

    return (
        <section aria-label="Nested Maps diagram" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
            <div className={cn(styles.bar, styles.nestedBar)}>
                <p>Drag or scroll to explore</p>
                <div className={cn(styles.controls, styles.nestedControls)}>
                    <Button type="button" variant="ghost" size="icon" aria-label="Zoom out diagram" onClick={() => changeZoom(-0.14)} disabled={zoom <= 0.22}><Minus className="size-4" aria-hidden /></Button>
                    <span className="min-w-10 max-[560px]:min-w-9 text-center text-xs tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
                    <Button type="button" variant="ghost" size="icon" aria-label="Zoom in diagram" onClick={() => changeZoom(0.14)} disabled={zoom >= 1.25}><Plus className="size-4" aria-hidden /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label="Center on current map" title="Center on current map" disabled={!graph.byId.has(active)} onClick={centerCurrent}><LocateFixed className="size-4" aria-hidden /></Button>
                    <Button type="button" variant="outline" size="sm" className={cn("gap-2", styles.nestedFit)} onClick={() => { manualZoom.current = true; fit(true); }}><Scan className="size-4" aria-hidden /> Fit map</Button>
                </div>
            </div>
            <div ref={pane} tabIndex={0} aria-label="Scrollable map diagram" className={cn(styles.viewport, 'h-[min(51dvh,27rem)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')}
                style={{ overflow: 'auto', touchAction: 'pan-x pan-y', overscrollBehavior: 'contain', scrollbarGutter: 'stable' }}
                onPointerDown={event => {
                    if (event.pointerType !== 'mouse' || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
                    const el = event.currentTarget;
                    drag.current = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
                    el.setPointerCapture?.(event.pointerId);
                }}
                onPointerMove={event => {
                    if (!drag.current) return;
                    event.currentTarget.scrollLeft = drag.current.left + drag.current.x - event.clientX;
                    event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY;
                }}
                onPointerUp={() => { drag.current = null; }}
                onLostPointerCapture={() => { drag.current = null; }}>
                <div className="relative overflow-hidden" style={{ width: Math.ceil(graph.width * zoom), height: Math.ceil(graph.height * zoom) }}>
                    <div className={styles.graph} style={{ width: graph.width, height: graph.height, transform: 'scale(' + zoom + ')' }}>
                        <svg aria-hidden="true" width={graph.width} height={graph.height} className="pointer-events-none absolute left-0 top-0">
                            {graph.nodes.map(node => {
                                const parent = node.parentId ? graph.byId.get(node.parentId) : undefined;
                                return parent && <path key={node.id} d={nestedMapConnector(parent, node)}
                                    data-from={parent.id} data-to={node.id}
                                    className={cn(styles.connector, path.has(node.id) && styles.highlight)}
                                    style={{ '--tone': path.has(node.id) ? node.tone : 'hsl(var(--muted-foreground))' } as CSSProperties} />;
                            })}
                        </svg>
                        <ol aria-label="Map family">
                            {graph.nodes.map(node => {
                                const label = node.entry?.topic ?? title;
                                const level = node.depth ? 'Level ' + node.depth : 'Main map';
                                const Icon = node.depth ? CanvasActionIcon.SubMap : CanvasActionIcon.NestedMaps;
                                const isSelected = node.id === selected;
                                const isCurrent = node.id === active;
                                const isCollapsed = collapsed.has(node.id);
                                const status = node.entry?.status;
                                return (
                                    <li key={node.id} data-map-id={node.id} data-level={node.depth} data-parent-id={node.parentId}
                                        className={cn(styles.node, !node.depth && styles.root, node.depth === 1 && styles.branch,
                                            isSelected && styles.selected, !isSelected && path.has(node.id) && styles.activePath)}
                                        style={{ left: node.x, top: node.y, width: node.w, height: node.h, '--tone': node.tone } as CSSProperties}>
                                        <button type="button" className={styles.nodeButton}
                                            aria-pressed={isSelected} aria-current={isCurrent ? 'true' : undefined}
                                            aria-label={label + ' ' + level + (isCurrent ? ' Current' : '')}
                                            title={label} onClick={() => onSelect(node.id)}>
                                            <span className={styles.icon}><Icon aria-hidden /></span>
                                            <span className="min-w-0">
                                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{level}{isCurrent && <span className="ml-1.5 font-bold text-emerald-500 dark:text-emerald-400">Current</span>}</span>
                                                <span className={styles.label}>{label}</span>
                                                {status === 'generating' && <span className="text-xs text-muted-foreground">Generating…</span>}
                                                {status === 'failed' && <span className="text-xs text-destructive">Generation failed</span>}
                                            </span>
                                        </button>
                                        {node.childCount > 0 && node.depth > 0 && !searching && <button type="button" className={styles.expand}
                                            aria-label={(isCollapsed ? 'Expand ' : 'Collapse ') + label} aria-expanded={!isCollapsed} onClick={() => onToggle(node.id)}>
                                            {isCollapsed ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
                                            {isCollapsed && <span aria-hidden>{node.childCount}</span>}
                                        </button>}
                                    </li>
                                );
                            })}
                        </ol>
                    </div>
                </div>
            </div>
        </section>
    );
}
