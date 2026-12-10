import { deleteSourceDraft, readSourceDraft, writeSourceDraft } from './source-draft-storage';

export function stagePdfUpload(sessionId: string, file: File) {
  return writeSourceDraft('pdf-drafts', sessionId, { file });
}

export async function readPdfUpload(sessionId: string) {
  const draft = await readSourceDraft<{ file: File }>('pdf-drafts', sessionId);
  if (!draft) return undefined;
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(draft.file);
  });
}

export function removePdfUpload(sessionId: string) {
  return deleteSourceDraft('pdf-drafts', sessionId);
}
