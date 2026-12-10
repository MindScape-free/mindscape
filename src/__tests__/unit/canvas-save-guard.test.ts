import { createCanvasSaveGuard, updateCanvasMapByKey } from '@/lib/canvas-save-guard';
import { createMockMindMapData } from '../helpers/test-data';

describe('Canvas save confirmation', () => {
  it('assigns a late insert’s ID only to its own draft and preserves newer edits', () => {
    const draft = createMockMindMapData({ id: undefined, canvasDraftId: 'draft-a', topic: 'Same title', summary: 'New edit' });
    const other = { ...draft, canvasDraftId: 'draft-b', summary: 'The active map' };
    const saved = { ...draft, id: 'saved-a', summary: 'Old snapshot' };

    const updated = updateCanvasMapByKey([draft, other], 'draft-a', saved, false);

    expect(updated[0]).toMatchObject({ id: 'saved-a', canvasDraftId: 'draft-a', summary: 'New edit' });
    expect(updated[1]).toBe(other);
  });

  it('keeps edits dirty until a successful write is acknowledged', () => {
    const guard = createCanvasSaveGuard();
    const clearDirty = jest.fn();
    guard.markEdited();
    const queued = guard.capture(clearDirty);

    expect(clearDirty).not.toHaveBeenCalled();
    queued.markCommitted();
    expect(clearDirty).toHaveBeenCalledTimes(1);
  });

  it('does not let an older in-flight save acknowledge newer edits', () => {
    const guard = createCanvasSaveGuard();
    const clearDirty = jest.fn();
    guard.markEdited();
    const older = guard.capture(clearDirty);
    guard.markEdited();
    const newer = guard.capture(clearDirty);

    older.markCommitted();
    expect(older.isCurrent()).toBe(false);
    expect(clearDirty).not.toHaveBeenCalled();
    newer.markCommitted();
    expect(clearDirty).toHaveBeenCalledTimes(1);
  });
});
