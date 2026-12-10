import type { NestedExpansionItem } from '@/types/mind-map';

const COLORS = [1, 3, 4, 2, 5].map(index => 'hsl(var(--chart-' + index + '))');
const PRIMARY = 'hsl(var(--primary))';
const COLUMN = 282;
const LEFT = 24;
const HEIGHT = 84;
const TOP = 96;
const ROW = 114;

export interface NestedMapPlacement {
  id: string;
  parentId?: string;
  entry?: NestedExpansionItem;
  depth: number;
  x: number;
  y: number;
  w: number;
  h: number;
  tone: string;
  childCount: number;
}

export function layoutNestedMaps(
  root: string,
  children: ReadonlyMap<string, readonly NestedExpansionItem[]>,
  collapsed: ReadonlySet<string>,
  matches?: ReadonlySet<string>,
) {
  const nodes: NestedMapPlacement[] = [];
  const byId = new Map<string, NestedMapPlacement>();
  let nextRow = TOP;
  let levels = 0;

  function place(id: string, depth: number, tone: string, parentId?: string, entry?: NestedExpansionItem) {
    const branches = (children.get(id) ?? []).filter(child => !matches || matches.has(child.id));
    const node = { id, parentId, entry, depth, tone, x: LEFT + depth * COLUMN, y: 0, w: depth === 0 ? 218 : 198, h: HEIGHT, childCount: branches.length };
    nodes.push(node);
    byId.set(id, node);
    levels = Math.max(levels, depth);

    const descendants: NestedMapPlacement[] = [];
    if (!collapsed.has(id) || matches) branches.forEach((child, index) => {
      if (!byId.has(child.id)) descendants.push(place(child.id, depth + 1, depth === 0 ? COLORS[index % COLORS.length] : tone, id, child));
    });
    if (descendants.length) node.y = (descendants[0].y + descendants[descendants.length - 1].y) / 2;
    else {
      node.y = nextRow;
      nextRow += ROW;
    }
    return node;
  }

  place(root, 0, PRIMARY);
  return { nodes, byId, levels, width: nodes.reduce((max, node) => Math.max(max, node.x + node.w + LEFT), 0), height: nextRow - ROW + HEIGHT / 2 + 24 };
}

export function nestedMapConnector(parent: NestedMapPlacement, child: NestedMapPlacement) {
  const start = parent.x + parent.w;
  const middle = (start + child.x) / 2;
  return 'M ' + start + ' ' + parent.y + ' C ' + middle + ' ' + parent.y + ', ' + middle + ' ' + child.y + ', ' + child.x + ' ' + child.y;
}
