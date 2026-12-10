import { getCompareAttachmentImage, getCompareAttachmentText, getCompareInputError } from '@/lib/compare-input';
import { userPromptTemplate } from '@/ai/compare/prompt';

it('requires both sides, accepts punctuation, and rejects duplicate text topics only', () => {
  expect(getCompareInputError('C++', '')).toMatch(/both sides/);
  expect(getCompareInputError('C++', 'C#')).toBeNull();
  expect(getCompareInputError('Open Source', ' open   source ')).toMatch(/different/);
  expect(getCompareInputError('Report', 'Report', true, true)).toBeNull();
});

it('preserves PDF text and puts a lone image on its actual comparison side', () => {
  const sourceA = getCompareAttachmentText({ type: 'pdf', content: 'Revenue: 999' });
  const imageB = getCompareAttachmentImage({ type: 'image', content: 'data:image/png;base64,SGVsbG8=' });
  expect(sourceA).toBe('Revenue: 999');
  expect(imageB?.inlineData.mimeType).toBe('image/png');
  expect(getCompareAttachmentImage({ type: 'image', content: 'not-an-image' })).toBeUndefined();
  const prompt = userPromptTemplate('Report', 'Screenshot', 'deep', null, null, 'technical', undefined, {
    sourceA, imageSides: ['B'], targetLang: 'hi', persona: 'Teacher',
  });
  expect(prompt).toContain('"attachmentTextA":"Revenue: 999"');
  expect(prompt).toContain('"imageOrder":["B"]');
  expect(prompt).toContain('"language":"hi"');
  expect(prompt).toContain('up to 7 useful criteria');
});
