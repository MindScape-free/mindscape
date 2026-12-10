export interface CanvasSaveConfirmation {
  isCurrent(): boolean;
  markCommitted(): void;
}

/** A save may acknowledge only the edit revision it actually wrote. */
export function createCanvasSaveGuard() {
  let revision = 0;

  return {
    markEdited() {
      revision++;
    },
    capture(onCommitted: () => void): CanvasSaveConfirmation {
      const savedRevision = revision;
      const isCurrent = () => savedRevision === revision;
      return {
        isCurrent,
        markCommitted() {
          if (isCurrent()) onCommitted();
        },
      };
    },
  };
}
