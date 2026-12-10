'use client';

import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';

import { createElement, memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type Dispatch, type SetStateAction } from 'react';
import { resolveMapIcon } from './map-icons';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, FileText, Focus, FolderOpen, Layers, Minus, Network, PanelRight, Plus, RefreshCw, Scan, X, type LucideIcon } from 'lucide-react';
import type { ExplanationMode, MindMapData, SubCategory } from '@/types/mind-map';
import { buildPracticeScope, type PracticeScope } from '@/lib/practice-scope';
import { getInitialTreeCollapsed, getTreeCategoryId, getTreeSubCategoryId, getTreeSubTopicId } from '@/lib/mind-map-expansion';
import { cn } from '@/lib/utils';
import { nodeInsight } from '@/lib/node-insight';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { BranchExportMenu } from './branch-export-menu';
import { ViewDetailsMenu } from './view-details-menu';
import { AskInChatMenu } from './ask-in-chat-menu';
import actionStyles from './node-action-appearance.module.css';
import { NodeRegenerationCards, NodeRegenerationLines, type NodeRegeneration } from './node-regeneration';
import { findEditTarget, subtreeNodes } from '@/lib/node-edits';
import { NodeEditMenu, type OpenNodeEdit } from './node-edit-controls';
import styles from './branch-view.module.css';

type Kind = 'root' | 'branch' | 'group' | 'concept';
type Node = {
    id: string; parentId?: string; kind: Kind; label: string; icon?: string;
    description?: string; concept?: SubCategory; practice?: PracticeScope; count: number; tone: string;
    x: number; y: number; w: number; h: number;
};
type Camera = { x: number; y: number; zoom: number };
type Point = { x: number; y: number };
// Keep the Explore card hierarchy; use chart accents only to trace branch families.
const BRANCH_ACCENTS = [
    'hsl(var(--chart-1))',
    'hsl(var(--chart-3))',
    'hsl(var(--chart-4))',
    'hsl(var(--chart-2))',
    'hsl(var(--chart-5))',
    'color-mix(in oklch, hsl(var(--chart-3)), hsl(var(--chart-4)))',
];
const CARD_KIND_LABEL: Record<Kind, string> = { root: 'Main topic', branch: 'Branch', group: 'Category', concept: 'Concept' };
const CARD_ICONS: Record<Kind, LucideIcon> = { root: Network, branch: Layers, group: FolderOpen, concept: FileText };
const GAP = 31;
const MIN_ZOOM = .01;
const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(2, zoom));

function getCardIcon(node: Node) {
    return resolveMapIcon(node.icon, CARD_ICONS[node.kind]);
}

function DetailAction({ icon: Icon, label, onClick, expanded }: {
    icon: LucideIcon; label: string; onClick: () => void; expanded?: boolean;
}) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <button type="button" className={styles.action} aria-label={label} aria-expanded={expanded} onClick={onClick}>
                    <Icon aria-hidden="true" />
                </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8}>{label}</TooltipContent>
        </Tooltip>
    );
}

interface MindMapTreeViewProps {
    onEditNode?: OpenNodeEdit;
    nodeRegeneration?: NodeRegeneration;
    data: MindMapData;
    onExploreContent?: () => void;
    allowPageScroll?: boolean;
    onNodeClick?: (node: SubCategory & { type: 'subcategory' }, mode: ExplanationMode, trigger?: HTMLElement | null) => void;
    generatingNode?: string | null;
    onExplainInChat?: (message: string) => void;
    onGenerateNewMap?: (topic: string, parentTopic?: string) => void;
    onExplainWithExample?: (topic: string, description: string) => void;
    onStartQuiz?: (topic: string) => void;
    onPracticeClick?: (scope: PracticeScope) => void;
    onGenerateImage?: (topic: string, description?: string) => void;
    focusedNodeName?: string | null;
    resonanceNodes?: string[];
    collapsedNodes?: Set<string>;
    onCollapsedNodesChange?: Dispatch<SetStateAction<Set<string>>>;
}

function layout(data: MindMapData, collapsed: Set<string>) {
    const root: Node = { id: 'root', kind: 'root', label: data.topic, icon: data.icon, count: 0, tone: 'hsl(var(--primary))', w: 220, h: 85, x: 14, y: 0 };
    const nodes = [root];
    const byId = new Map([[root.id, root]]);
    let nextRow = 62;
    function add(input: Omit<Node, 'w' | 'h' | 'x' | 'y'>, depth: number, children?: () => Node[]) {
        const node: Node = { ...input, w: 205, h: 66, x: 14 + depth * 285, y: 0 };
        nodes.push(node);
        byId.set(node.id, node);
        const visible = collapsed.has(node.id) ? [] : children?.() ?? [];
        if (visible.length) node.y = (visible[0].y + visible[visible.length - 1].y) / 2;
        else {
            node.y = nextRow;
            nextRow += node.h + GAP;
        }
        return node;
    }
    const branches = data.mode !== 'compare' ? (data.subTopics ?? []).map((branch, i) => {
        const id = getTreeSubTopicId(branch, i);
        const tone = BRANCH_ACCENTS[i % BRANCH_ACCENTS.length];
        return add({ id, kind: 'branch', parentId: root.id, label: branch.name, icon: branch.icon, description: nodeInsight(branch, branch.categories)?.text, practice: buildPracticeScope('Sub-topic', branch, [data.topic]), count: branch.categories?.length ?? 0, tone }, 1,
            () => (branch.categories ?? []).map((group, j) => {
                const groupId = getTreeCategoryId(group, id, j);
                return add({ id: groupId, kind: 'group', parentId: id, label: group.name, icon: group.icon, description: nodeInsight(group, group.subCategories)?.text, practice: buildPracticeScope('Category', group, [data.topic, branch.name]), count: group.subCategories?.length ?? 0, tone }, 2,
                    () => (group.subCategories ?? []).map((concept, k) => add({
                        id: getTreeSubCategoryId(concept, groupId, k), kind: 'concept', parentId: groupId,
                        label: concept.name, icon: concept.icon, description: concept.description || concept.insight, practice: buildPracticeScope('Concept', concept, [data.topic, branch.name, group.name]), count: 0, tone, concept,
                    }, 3)));
            }));
    }) : [];
    root.y = branches.length ? (branches[0].y + branches[branches.length - 1].y) / 2 : 62;
    root.count = branches.length;
    let width = 0, height = 0;
    for (const node of nodes) {
        width = Math.max(width, node.x + node.w + 14);
        height = Math.max(height, node.y + node.h / 2 + 18);
    }
    return { nodes, byId, root, branches, width, height };
}

function getPath(node: Node, byId: Map<string, Node>) {
    const path = [node];
    let current = node;
    while (current.parentId) {
        const parent = byId.get(current.parentId);
        if (!parent) break;
        path.unshift(parent);
        current = parent;
    }
    return path;
}

function zoomAround(camera: Camera, factor: number, point: Point): Camera {
    const zoom = clampZoom(camera.zoom * factor);
    const ratio = zoom / camera.zoom;
    return { zoom, x: point.x - (point.x - camera.x) * ratio, y: point.y - (point.y - camera.y) * ratio };
}

export const MindMapTreeView = memo(function MindMapTreeView({
    data, allowPageScroll = false, onEditNode, nodeRegeneration, onExploreContent, onNodeClick, generatingNode, onExplainInChat, onStartQuiz, onPracticeClick, onGenerateImage,
    focusedNodeName, collapsedNodes: providedCollapsed, onCollapsedNodesChange,
}: MindMapTreeViewProps) {
    const viewport = useRef<HTMLDivElement>(null);
    const pointers = useRef(new Map<number, Point>());
    const [camera, setCamera] = useState<Camera>({ x: 30, y: 32, zoom: 1 });
    const [moving, setMoving] = useState(false);
    const [selectedId, setSelectedId] = useState('root');
    const [detailsOpen, setDetailsOpen] = useState(false);
    const detailsId = useId();
    const closeButton = useRef<HTMLButtonElement>(null);
    const detailPanel = useRef<HTMLElement>(null);
    const revealFrame = useRef<number | null>(null);
    const detailsToggle = useRef<HTMLButtonElement>(null);
    const detailScroll = useRef<HTMLDivElement>(null);
    const detailOpener = useRef<HTMLElement | null>(null);
    const focusPanelOnOpen = useRef(false);
    const [internalCollapsed, setInternalCollapsed] = useState(() => getInitialTreeCollapsed(data));
    const collapsed = providedCollapsed ?? internalCollapsed;
    const setCollapsed = onCollapsedNodesChange ?? setInternalCollapsed;
    const graph = useMemo(() => layout(data, collapsed), [data, collapsed]);
    const selected = graph.byId.get(selectedId) ?? graph.root;
    const regeneratingIds = useMemo(() => {
        const target = nodeRegeneration && data.mode !== 'compare' && findEditTarget(data.subTopics ?? [], nodeRegeneration.nodeId);
        return new Set(target ? subtreeNodes(target).map(node => node.id) : []);
    }, [data, nodeRegeneration]);
    const selectedRegenerating = regeneratingIds.has(selected.id);
    const path = getPath(selected, graph.byId);
    const activePath = new Set(path.map(node => node.id));

    function focusNode(node: Node, center = false, select = true) {
        if (select) setSelectedId(node.id);
        const el = viewport.current;
        if (!el || !el.clientWidth || !el.clientHeight) return;
        setCamera(prev => {
            const zoom = center ? Math.max(.78, prev.zoom) : prev.zoom;
            if (center) return { x: el.clientWidth / 2 - (node.x + node.w / 2) * zoom, y: el.clientHeight / 2 - node.y * zoom, zoom };
            const x = prev.x + node.x * zoom, y = prev.y + (node.y - node.h / 2) * zoom;
            const dx = x < 16 ? 16 - x : x + node.w * zoom > el.clientWidth - 16 ? el.clientWidth - 16 - (x + node.w * zoom) : 0;
            const dy = y < 16 ? 16 - y : y + node.h * zoom > el.clientHeight - 16 ? el.clientHeight - 16 - (y + node.h * zoom) : 0;
            return dx || dy ? { x: prev.x + dx, y: prev.y + dy, zoom } : prev;
        });
    }

    const fitMap = useCallback((overview = false) => {
        const el = viewport.current;
        if (!el?.clientWidth || !el.clientHeight) return;
        const w = el.clientWidth, h = el.clientHeight;
        const first = graph.branches[0];
        const extent = overview && first ? first.x + first.w + 14 : graph.width;
        const zoom = Math.max(overview ? .59 : MIN_ZOOM, Math.min(1, (w - 28) / extent, (h - 28) / graph.height));
        setCamera({
            x: Math.max(overview ? 9 : 14, (w - extent * zoom) / 2),
            y: overview && graph.height * zoom > h ? h / 2 - graph.root.y * zoom : Math.max(14, (h - graph.height * zoom) / 2),
            zoom,
        });
    }, [graph]);

    // Start with a readable overview before the learner opens any branches.
    const didFit = useRef(false);
    useEffect(() => {
        if (didFit.current) return;
        const el = viewport.current;
        if (!el) return;
        const initial = () => {
            if (!didFit.current && el.clientWidth > 0 && el.clientHeight > 0) {
                didFit.current = true;
                fitMap(true);
            }
        };
        initial();
        if (didFit.current || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(initial);
        observer.observe(el);
        return () => observer.disconnect();
    }, [fitMap]);

    const lastExternalFocus = useRef<string | null>(null);
    useEffect(() => {
        if (!focusedNodeName) { lastExternalFocus.current = null; return; }
        if (lastExternalFocus.current === focusedNodeName) return;
        const target = graph.nodes.find(node => node.label.toLowerCase() === focusedNodeName.toLowerCase());
        if (!target) return;
        const frame = requestAnimationFrame(() => {
            lastExternalFocus.current = focusedNodeName;
            focusNode(target, true);
        });
        return () => cancelAnimationFrame(frame);
    }, [focusedNodeName, graph]);

    useEffect(() => {
        const el = viewport.current;
        if (!el) return;
        const wheel = (event: WheelEvent) => {
            if (event.ctrlKey || event.metaKey) {
                event.preventDefault();
                const rect = el.getBoundingClientRect();
                setCamera(c => zoomAround(c, Math.exp(-event.deltaY * .002), { x: event.clientX - rect.left, y: event.clientY - rect.top }));
            } else if (event.shiftKey) {
                event.preventDefault();
                setCamera(c => ({ ...c, x: c.x - (event.deltaX || event.deltaY) }));
            }
        };
        el.addEventListener('wheel', wheel, { passive: false });
        return () => el.removeEventListener('wheel', wheel);
    }, []);

    const previousCollapsed = useRef(collapsed);
    useLayoutEffect(() => {
        const previous = previousCollapsed.current;
        previousCollapsed.current = collapsed;
        if (previous === collapsed) return;
        // Only structural expansion changes reset manual pan and zoom.
        if (previous.size !== collapsed.size || [...previous].some(id => !collapsed.has(id))) fitMap();
    }, [collapsed, fitMap]);

    function toggle(node: Node) {
        setSelectedId(node.id);
        setCollapsed(prev => {
            const next = new Set(prev);
            if (next.has(node.id)) next.delete(node.id);
            else next.add(node.id);
            return next;
        });
    }
    function zoomBy(factor: number) {
        const el = viewport.current;
        if (el) setCamera(c => zoomAround(c, factor, { x: el.clientWidth / 2, y: el.clientHeight / 2 }));
    }
    function startPan(e: PointerEvent<HTMLDivElement>) {
        if (e.button !== 0 || (e.target as HTMLElement).closest?.('button')) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        setMoving(true);
    }
    function movePan(e: PointerEvent<HTMLDivElement>) {
        const old = pointers.current.get(e.pointerId);
        if (!old) return;
        const next = { x: e.clientX, y: e.clientY };
        const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
        pointers.current.set(e.pointerId, next);
        const rect = e.currentTarget.getBoundingClientRect();
        setCamera(c => {
            if (other) {
                const distance = Math.hypot(old.x - other.x, old.y - other.y);
                if (distance > 0) return zoomAround(c, Math.hypot(next.x - other.x, next.y - other.y) / distance,
                    { x: (next.x + other.x) / 2 - rect.left, y: (next.y + other.y) / 2 - rect.top });
            }
            return { ...c, x: c.x + next.x - old.x, y: c.y + next.y - old.y };
        });
    }
    function endPan(e: PointerEvent<HTMLDivElement>) {
        pointers.current.delete(e.pointerId);
        if (!pointers.current.size) setMoving(false);
    }

    const cancelDetailReveal = useCallback(() => {
        if (revealFrame.current === null) return;
        cancelAnimationFrame(revealFrame.current);
        revealFrame.current = null;
    }, []);
    useEffect(() => cancelDetailReveal, [cancelDetailReveal]);

    function openDetails(trigger: HTMLElement, moveFocus = false) {
        detailOpener.current = trigger;
        if (moveFocus && detailsOpen && closeButton.current) closeButton.current.focus({ preventScroll: true });
        else focusPanelOnOpen.current = moveFocus;
        setDetailsOpen(true);
        if (window.matchMedia("(max-width: 560px)").matches) {
            cancelDetailReveal();
            revealFrame.current = requestAnimationFrame(() => {
                revealFrame.current = null;
                detailPanel.current?.scrollIntoView?.({
                    block: "nearest",
                    inline: "nearest",
                    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
                });
            });
        }
    }

    function closeDetails(restoreFocus = true) {
        cancelDetailReveal();
        setDetailsOpen(false);
        focusPanelOnOpen.current = false;
        if (restoreFocus) {
            const target = detailOpener.current?.isConnected ? detailOpener.current : detailsToggle.current;
            target?.focus({ preventScroll: true });
        }
    }

    const fittedForDetails = useRef(false);
    useLayoutEffect(() => {
        if (!detailsOpen) {
            fittedForDetails.current = false;
            return;
        }
        // Also fit when opening details because the available map space changes.
        if (!fittedForDetails.current) {
            fitMap();
            fittedForDetails.current = true;
        }
        if (focusPanelOnOpen.current) {
            closeButton.current?.focus({ preventScroll: true });
            focusPanelOnOpen.current = false;
        }
    }, [detailsOpen, fitMap]);

    useEffect(() => {
        if (detailScroll.current) detailScroll.current.scrollTop = 0;
    }, [selected.id]);

    const description = selected.description?.trim();
    const canExpandSelected = selected.kind !== 'root' && selected.count > 0;
    const selectedExpanded = !collapsed.has(selected.id);
    const hasActions = selected.kind !== 'root' || Boolean(onGenerateImage || onExplainInChat);
    return (
        <section className={styles.shell} aria-label="Branch View workspace" onKeyDown={event => {
            if (event.key === 'Escape' && !event.defaultPrevented && detailsOpen) {
                event.preventDefault();
                event.stopPropagation();
                closeDetails();
            }
        }}>
            <header className={styles.bar}>
                <p>{detailsOpen ? <><span className={styles.detailsBelow}>The selected card opens below the map.</span><span className={styles.detailsBeside}>Select a card for details. Drag the map to move.</span></> : graph.branches.length ? 'Select a card for details. Drag the map to move.' : 'This map has no branches yet.'}</p>
                <div className={styles.controls} aria-label="Map navigation">
                    {graph.branches.length > 0 && <select aria-label="Jump to a branch" className={styles.jump} value="" onChange={e => {
                        const node = graph.byId.get(e.target.value);
                        if (node) {
                            focusNode(node, true);
                            openDetails(e.currentTarget);
                        }
                    }}>
                        <option value="">Jump to a branch</option>
                        <option value="root">Main topic</option>
                        {graph.branches.map((node, i) => <option key={node.id} value={node.id}>{i + 1}. {node.label}</option>)}
                    </select>}
                    <button type="button" className={cn(styles.control, styles.zoomOut)} aria-label="Zoom Out" disabled={camera.zoom <= MIN_ZOOM} onClick={() => zoomBy(1 / 1.18)}><Minus aria-hidden="true" /></button>
                    <button type="button" className={cn(styles.control, styles.zoomIn)} aria-label="Zoom In" disabled={camera.zoom >= 2} onClick={() => zoomBy(1.18)}><Plus aria-hidden="true" /></button>
                    <button type="button" className={cn(styles.control, styles.fitControl)} onClick={() => fitMap()}><Scan aria-hidden="true" /> Fit map</button>
                    <BranchExportMenu nodes={graph.nodes} />
                </div>
                <button type="button" ref={detailsToggle} className={cn(styles.control, styles.detailsToggle)} aria-label={detailsOpen ? 'Hide details' : 'Show details'}
                    aria-controls={detailsId} aria-expanded={detailsOpen}
                    onClick={event => detailsOpen ? closeDetails(false) : openDetails(event.currentTarget, event.detail === 0)}>
                    <PanelRight aria-hidden="true" /> <span className={styles.wideLabel}>{detailsOpen ? 'Hide details' : 'Show details'}</span><span className={styles.shortLabel} aria-hidden="true">{detailsOpen ? 'Hide' : 'Details'}</span>
                </button>
            </header>
            <div className={cn(styles.workspace, detailsOpen && styles.withDetails)}>
                <div className={cn(styles.viewport, allowPageScroll && styles.pageScrollViewport)} ref={viewport} role="region" aria-label="Connected branches" tabIndex={0}
                    onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={endPan}
                    onKeyDown={e => {
                        if (e.target !== e.currentTarget) return;
                        const dirs: Record<string, Point> = { ArrowLeft: { x: 55, y: 0 }, ArrowRight: { x: -55, y: 0 }, ArrowUp: { x: 0, y: 55 }, ArrowDown: { x: 0, y: -55 } };
                        if (e.key in dirs) {
                            e.preventDefault();
                            const d = dirs[e.key];
                            setCamera(c => ({ ...c, x: c.x + d.x, y: c.y + d.y }));
                        } else if (['+', '=', '-', '0'].includes(e.key)) {
                            e.preventDefault();
                            if (e.key === '0') fitMap();
                            else zoomBy(e.key === '-' ? 1 / 1.18 : 1.18);
                        }
                    }}>
                    <div className={cn(styles.graph, !moving && styles.cameraMotion)} style={{ transform: 'translate(' + camera.x + 'px, ' + camera.y + 'px) scale(' + camera.zoom + ')' }}>
                        <svg aria-hidden="true" width={graph.width} height={graph.height} className="pointer-events-none absolute left-0 top-0 overflow-visible">
                            {graph.nodes.map(node => {
                                const parent = node.parentId ? graph.byId.get(node.parentId) : undefined;
                                if (!parent) return null;
                                const start = parent.x + parent.w;
                                const mid = (start + node.x) / 2;
                                return <path key={node.id} className={cn(styles.connector, node.kind === 'branch' && styles.firstConnector, activePath.has(node.id) && styles.highlight)} style={{ '--tone': node.tone } as CSSProperties}
                                    d={'M ' + start + ' ' + parent.y + ' C ' + mid + ' ' + parent.y + ', ' + mid + ' ' + node.y + ', ' + node.x + ' ' + node.y} />;
                            })}
                        </svg>
                        {graph.nodes.map(node => {
                            const Icon = getCardIcon(node);
                            const canExpand = node.kind !== 'root' && node.count > 0;
                            const isCollapsed = collapsed.has(node.id);
                            const isSelected = selected.id === node.id;
                            const showingPlaceholder = regeneratingIds.has(node.id);
                            const isRegenerationRoot = nodeRegeneration?.nodeId === node.id;
                            return <div key={node.id} className={cn(styles.node, node.kind === 'root' && styles.root, node.kind === 'branch' && styles.branch, isSelected && styles.selected, !isSelected && activePath.has(node.id) && styles.activePath)}
                                style={{ '--tone': node.tone, left: node.x, top: node.y, width: node.w, height: node.h } as CSSProperties}>
                                <button type="button" className={styles.nodeButton} aria-label={showingPlaceholder ? node.label + ", regenerating" : node.label} aria-pressed={isSelected} title={node.label}
                                    disabled={showingPlaceholder && !isRegenerationRoot}
                                    onClick={event => {
                                        focusNode(node);
                                        if (node.kind !== 'root') onExploreContent?.();
                                        openDetails(event.currentTarget, event.detail === 0);
                                    }} onFocus={() => {
                                        // Keyboard traversal should not leave the focused card outside the viewport.
                                        if (document.activeElement?.matches(':focus-visible')) {
                                            const el = viewport.current;
                                            if (!el) return;
                                            const r = el.getBoundingClientRect();
                                            const b = document.activeElement.getBoundingClientRect();
                                            if (b.left < r.left || b.right > r.right || b.top < r.top || b.bottom > r.bottom) focusNode(node, false, false);
                                        }
                                    }}>
                                    <span className={styles.icon}>{isRegenerationRoot ? <RefreshCw aria-hidden="true" className="motion-safe:animate-spin" /> : <Icon aria-hidden="true" />}</span>
                                    {showingPlaceholder && !isRegenerationRoot ? <NodeRegenerationLines /> : <span className={styles.label}>{node.label}</span>}
                                    {isRegenerationRoot && <span role="status" className="sr-only">Regenerating {node.label}</span>}
                                </button>
                                {canExpand && <button type="button" className={styles.expand} aria-label={(isCollapsed ? 'Expand ' : 'Collapse ') + node.label} aria-expanded={!isCollapsed}
                                    title={(isCollapsed ? 'Show ' : 'Hide ') + node.count + ' connected ' + (node.count === 1 ? 'card' : 'cards')}
                                    onClick={() => toggle(node)}>
                                    {isCollapsed ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                                    {isCollapsed && <span aria-hidden="true">{node.count}</span>}
                                </button>}
                            </div>;
                        })}
                    </div>
                </div>
                <aside ref={detailPanel} id={detailsId} hidden={!detailsOpen} className={styles.detail} aria-label="Selected card details"
                    style={{ '--detail-tone': selected.tone } as CSSProperties}>
                    <div className={styles.detailHeader}>
                        <div className={styles.detailIdentity}>
                            <span className={styles.detailIcon}>{createElement(getCardIcon(selected), { 'aria-hidden': true })}</span>
                            <div className={styles.detailHeading}>
                                <div className={styles.detailKind}>{CARD_KIND_LABEL[selected.kind]}</div>
                                <h2>{selected.label}</h2>
                            </div>
                        </div>
                        <button type="button" ref={closeButton} className={styles.detailClose} aria-label="Close details" title="Close details" onClick={() => closeDetails()}>
                            <X aria-hidden="true" />
                        </button>
                    </div>
                    <div ref={detailScroll} className={styles.detailScroll} tabIndex={0} aria-label="Card notes">
                        {path.length > 1 && <nav className={styles.crumb} aria-label="Path to selected card">
                            {path.slice(0, -1).map((node, index) => (
                                <span key={node.id}>
                                    {index > 0 && <ChevronRight aria-hidden="true" />}
                                    <button type="button" onClick={() => focusNode(node, true)}>{node.label}</button>
                                </span>
                            ))}
                        </nav>}
                        <div className={styles.detailBody}>
                            {selectedRegenerating && nodeRegeneration ? <NodeRegenerationCards name={nodeRegeneration.name} count={selected.count || 1} compact /> : <p aria-live="polite">{description || (selected.count ? 'Choose a connected card to see what it covers.' : 'No notes are available for this card.')}</p>}
                            {generatingNode === selected.label && <p role="status">Generating.</p>}
                        </div>
                    </div>
                    {hasActions && !selectedRegenerating && <TooltipProvider delayDuration={250}>
                        <div className={cn(styles.actions, actionStyles.group)} role="group" aria-label="Card actions">
                            {canExpandSelected && <DetailAction icon={selectedExpanded ? ChevronsDownUp : ChevronsUpDown}
                                label={(selectedExpanded ? 'Hide' : 'Show') + ' connected cards'} expanded={selectedExpanded} onClick={() => toggle(selected)} />}
                            {selected.kind !== 'root' && <DetailAction icon={Focus} label="Center card" onClick={() => focusNode(selected, true)} />}
                            {onNodeClick && selected.concept && <ViewDetailsMenu className={styles.action} onSelect={(mode, trigger) => onNodeClick({ ...selected.concept!, type: 'subcategory' }, mode, trigger)} />}
                            {onGenerateImage && <DetailAction icon={CanvasActionIcon.GenerateImage} label={CanvasActionLabel.GenerateImage} onClick={() => onGenerateImage(selected.label, description)} />}
                            {onPracticeClick && selected.practice && <DetailAction icon={CanvasActionIcon.Practice} label={CanvasActionLabel.Practice} onClick={() => {
                                if (selected.practice) onPracticeClick(selected.practice);
                            }} />}
                            {selected.kind !== 'root' && onStartQuiz && <DetailAction icon={CanvasActionIcon.Quiz} label={CanvasActionLabel.Quiz} onClick={() => onStartQuiz(selected.label)} />}
                            {onExplainInChat && <AskInChatMenu topic={selected.label} ancestors={path.slice(0, -1).map(node => node.label)} className={styles.action} onAsk={prompt => {
                                closeDetails(false);
                                onExplainInChat(prompt);
                            }} />}
                            {selected.kind !== 'root' && <NodeEditMenu nodeId={selected.id} onEdit={onEditNode} extend={selected.kind !== 'concept'} className={styles.action} />}
                        </div>
                    </TooltipProvider>}
                </aside>
            </div>
        </section>
    );
});
