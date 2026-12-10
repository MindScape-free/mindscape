export interface BranchExportNode {
    id: string;
    parentId?: string;
    label: string;
    tone: string;
}

export interface ExportCard extends BranchExportNode {
    x: number;
    y: number;
    width: number;
    height: number;
    lines: string[];
}

export interface BranchExportLayout {
    width: number;
    height: number;
    cards: ExportCard[];
    links: Array<{ from: ExportCard; to: ExportCard }>;
}

const PADDING = 34;
const COLUMN_WIDTH = 302;
const HORIZONTAL_GAP = 76;
const VERTICAL_GAP = 24;
export const EXPORT_FONT_SIZE = 17;
export const EXPORT_LINE_HEIGHT = 23;
export const EXPORT_TEXT_INSET = 24;

function wrapLabel(label: string, measure: (text: string) => number, limit: number) {
    const lines: string[] = [];
    let line = '';
    const source = label.trim();
    for (const word of source.split(/\s+/u)) {
        if (measure(word) > limit) {
            if (line) { lines.push(line); line = ''; }
            // Break long unspaced labels without cutting Unicode grapheme clusters.
            const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word);
            for (const { segment } of graphemes) {
                if (line && measure(line + segment) > limit) { lines.push(line); line = ''; }
                line += segment;
            }
        } else {
            const next = line ? line + ' ' + word : word;
            if (line && measure(next) > limit) {
                lines.push(line);
                line = word;
            } else line = next;
        }
    }
    lines.push(line);
    return lines;
}

/** Re-layout the visible tree at export scale, independently of pan, zoom and screen width. */
export function layoutBranchExport(nodes: readonly BranchExportNode[], measure: (text: string) => number): BranchExportLayout {
    const root = nodes.find(node => node.parentId === undefined);
    if (!root) throw new Error('There is no branch map to download yet.');
    const children = new Map<string, BranchExportNode[]>();
    for (const node of nodes) {
        if (node.parentId === undefined) continue;
        const siblings = children.get(node.parentId) ?? [];
        siblings.push(node);
        children.set(node.parentId, siblings);
    }
    const cards: ExportCard[] = [];
    const links: BranchExportLayout['links'] = [];
    const visited = new Set<string>();
    let width = 0;
    function build(node: BranchExportNode, depth: number) {
        if (visited.has(node.id)) throw new Error('This map has repeated branches and can’t be downloaded.');
        visited.add(node.id);
        const lines = wrapLabel(node.label, measure, COLUMN_WIDTH - 2 * EXPORT_TEXT_INSET - 8);
        const height = Math.max(62, lines.length * EXPORT_LINE_HEIGHT + 24);
        const card: ExportCard = {
            ...node, lines, x: PADDING + depth * (COLUMN_WIDTH + HORIZONTAL_GAP), y: 0,
            width: COLUMN_WIDTH, height,
        };
        cards.push(card);
        width = Math.max(width, card.x + card.width + PADDING);
        const nested = (children.get(node.id) ?? []).map(child => build(child, depth + 1));
        for (const branch of nested) links.push({ from: card, to: branch.card });
        const nestedHeight = nested.reduce((sum, branch) => sum + branch.height, 0) + Math.max(0, nested.length - 1) * VERTICAL_GAP;
        const subtreeHeight = Math.max(height, nestedHeight);
        return {
            card,
            height: subtreeHeight,
            position(top: number) {
                card.y = top + (subtreeHeight - height) / 2;
                let next = top + (subtreeHeight - nestedHeight) / 2;
                for (const branch of nested) {
                    branch.position(next);
                    next += branch.height + VERTICAL_GAP;
                }
            },
        };
    }
    const tree = build(root, 0);
    tree.position(PADDING);
    if (cards.length !== nodes.length) throw new Error('Some branches are disconnected. Reopen the map and try again.');
    return { width, height: tree.height + PADDING * 2, cards, links };
}

/** Uniform scaling, never clipping or distorting the diagram. */
export function fitBranchExport(layout: Pick<BranchExportLayout, 'width' | 'height'>, maxWidth: number, maxHeight: number, maxScale = 1) {
    const scale = Math.min(maxWidth / layout.width, maxHeight / layout.height, maxScale);
    return { width: layout.width * scale, height: layout.height * scale, scale };
}
