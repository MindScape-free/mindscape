import { createCanvasSaveGuard } from '@/lib/canvas-save-guard';

describe('Canvas save confirmation', () => {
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
