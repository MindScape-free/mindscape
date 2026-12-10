import type { MindMapData, NestedExpansionItem } from '@/types/mind-map';

type MainMap = { id?: string; topic: string; icon?: string; fullData?: MindMapData };
const LOCAL_MAIN = '__local_main__';

export function resolveNestedMaps({
    current, stack, local, root, saved,
}: {
    current: MindMapData;
    stack: readonly MindMapData[];
    local: readonly NestedExpansionItem[];
    root?: { id: string; topic: string; icon?: string } | null;
    saved?: readonly NestedExpansionItem[];
}): { main: MainMap; entries: NestedExpansionItem[]; activeId?: string; mainKnown: boolean; visited: Set<string> } {
    const maps = new Map<string, MindMapData>();
    for (const map of [...stack, current]) if (map.id) maps.set(map.id, map);
    const currentId = current.id || LOCAL_MAIN;
    const entries = new Map<string, NestedExpansionItem>();
    const parentOf = (item: NestedExpansionItem) => item.parentMapId || item.fullData?.parentMapId;

    // A previous request can still be displayed while another family loads.
    const savedFamilyIsCurrent = root && (root.id === current.id || root.id === current.parentMapId
        || saved?.some(item => item.id === current.id || item.id === current.parentMapId));
    if (savedFamilyIsCurrent) {
        for (const item of saved ?? []) entries.set(item.id, item);
    }

    const addEmbedded = (map: MindMapData, expansionList = map.nestedExpansions ?? []) => {
        for (const item of expansionList) {
            const before = entries.get(item.id);
            const parentMapId = parentOf(item) || (before && parentOf(before)) || map.id || LOCAL_MAIN;
            entries.set(item.id, { ...before, ...item, parentMapId, fullData: item.fullData ?? before?.fullData });
        }
    };
    for (const map of maps.values()) addEmbedded(map);
    addEmbedded(current, [...(current.nestedExpansions ?? []), ...local]);

    // A just-generated sub-map can be in the stack before its hierarchy fetch finishes.
    for (const [id, map] of maps) {
        if (map.parentMapId && !entries.has(id)) entries.set(id, {
            id, parentMapId: map.parentMapId, parentName: maps.get(map.parentMapId)?.topic ?? '',
            topic: map.topic, icon: map.icon ?? 'file-text', depth: 1,
            createdAt: map.createdAt ?? 0, subCategories: [], fullData: map, status: 'completed',
        });
    }

    const ancestors = new Set<string>([currentId]);
    let rootId = currentId, missingParent = false;
    for (;;) {
        const map = maps.get(rootId);
        const entry = entries.get(rootId);
        const parent = map?.parentMapId || (entry && parentOf(entry));
        if (!parent || ancestors.has(parent)) break;
        ancestors.add(parent);
        if (!maps.has(parent) && !entries.has(parent) && !(savedFamilyIsCurrent && root?.id === parent)) {
            missingParent = true;
            break;
        }
        rootId = parent;
    }
    if (savedFamilyIsCurrent && root) {
        rootId = root.id;
        missingParent = false;
    }
    const rootData = maps.get(rootId) || (rootId === currentId ? current : undefined);
    const main: MainMap = {
        id: rootId === LOCAL_MAIN ? undefined : rootId,
        topic: rootData?.topic ?? (savedFamilyIsCurrent && root ? root.topic : current.topic),
        icon: rootData?.icon ?? root?.icon,
        fullData: rootData,
    };
    const children = new Map<string, NestedExpansionItem[]>();
    for (const item of entries.values()) {
        const parent = parentOf(item);
        if (!parent || parent === item.id) continue;
        const siblings = children.get(parent) ?? [];
        siblings.push(item);
        children.set(parent, siblings);
    }
    const family: NestedExpansionItem[] = [];
    const visited = new Set([rootId]);
    const walk = (id: string, parentName: string, depth: number) => {
        for (const child of children.get(id) ?? []) {
            if (visited.has(child.id)) continue;
            visited.add(child.id);
            family.push({ ...child, parentMapId: id, parentName, depth });
            walk(child.id, child.topic, depth + 1);
        }
    };
    walk(rootId, main.topic, 1);
    return { main, entries: family, activeId: current.id, mainKnown: !missingParent, visited };
}
