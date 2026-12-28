import type { MindMapData } from '@/types/mind-map';

export const canvasMapKey = (map?: MindMapData) => map?.canvasDraftId ?? map?.id;

export function updateCanvasMapByKey(
  stack: MindMapData[],
  key: string,
  data: MindMapData,
  replaceSnapshot: boolean,
) {
  return stack.map(map => {
    if (canvasMapKey(map) !== key && map.id !== key) return map;
    if (replaceSnapshot) return { ...map, ...data };
    return map.id ? map : { ...map, id: data.id, userId: data.userId };
  });
}

export interface CanvasSaveConfirmation {
  isCurrent(): boolean;
  markCommitted(): void;
}

/** A save may acknowledge only the edit revision it actually wrote. */
export function createCanvasSaveGuard() {
  let revision = 0;
  let committedRevision = 0;

  return {
    isDirty() { return revision !== committedRevision; },
    markEdited() {
      revision++;
    },
    capture(onCommitted: () => void): CanvasSaveConfirmation {
      const savedRevision = revision;
      const isCurrent = () => savedRevision === revision;
      return {
        isCurrent,
        markCommitted() {
          if (isCurrent()) { committedRevision = savedRevision; onCommitted(); }
        },
      };
    },
  };
}
