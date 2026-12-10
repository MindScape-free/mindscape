export type CompareSearchErrorCode = 'COMPARE_SEARCH_AUTH' | 'COMPARE_SEARCH_UNAVAILABLE';

export const MAX_COMPARE_TOPIC_LENGTH = 200;
export const MAX_COMPARE_SOURCE_CHARS = 100_000;

type CompareAttachment = { content?: string; type?: string };

export function normalizeCompareTopic(value: string): string {
  return value.trim().replace(/\s+/gu, ' ');
}

export function getCompareInputError(
  topicA: string, topicB: string, hasAttachmentA = false, hasAttachmentB = false,
): string | null {
  const [a, b] = [normalizeCompareTopic(topicA), normalizeCompareTopic(topicB)];
  if ((!a && !hasAttachmentA) || (!b && !hasAttachmentB)) return 'Add a topic or a file on both sides.';
  if (a.length > MAX_COMPARE_TOPIC_LENGTH || b.length > MAX_COMPARE_TOPIC_LENGTH) return 'Keep each topic to 200 characters or less.';
  if (!hasAttachmentA && !hasAttachmentB && a.toLowerCase() === b.toLowerCase()) return 'Choose two different topics to compare.';
  return null;
}

export function getCompareAttachmentText(attachment: CompareAttachment): string | undefined {
  return attachment.type !== 'image' ? attachment.content?.trim() || undefined : undefined;
}

export function getCompareAttachmentImage(attachment: CompareAttachment) {
  if (attachment.type !== 'image') return undefined;
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(attachment.content || '');
  return match ? { inlineData: { mimeType: match[1], data: match[2] } } : undefined;
}
