import { canvasLoadingTitle, canvasSourcePreview } from '@/lib/canvas-source-preview';

it('keeps the requested focus and shows only the website host', () => {
  expect(canvasSourcePreview('website', {
    file: 'https://example.org/private?token=secret#section', text: '  Learn   photosynthesis  ',
  })).toEqual({ label: 'Website', topic: 'Learn photosynthesis', detail: 'example.org' });
});

it('shows a short excerpt of pasted text, but not uploaded or merged source contents', () => {
  expect(canvasSourcePreview('text', { file: 'Plants use light. '.repeat(50) }).detail).toMatch(/^Plants use light\..{1,180}…$/);
  for (const type of ['pdf', 'multi', 'image', 'constructor']) {
    expect(canvasSourcePreview(type, { file: 'PRIVATE CONTENT' }).detail).toBeUndefined();
  }
});

it('keeps an uploaded source label when there is no explicit topic', () => {
  expect(canvasSourcePreview('pdf', { file: 'not shown' })).toEqual({ label: 'PDF document', topic: undefined });
});

it('never labels a saved-map refresh with an unrelated or new-map title', () => {
  expect(canvasLoadingTitle({ isSaved: true, topic: 'Old route title' })).toBe('Opening saved map');
  expect(canvasLoadingTitle({ isSaved: true, savedTitle: 'Lenovo Laptops', streamedTitle: 'Partial name' })).toBe('Lenovo Laptops');
  expect(canvasLoadingTitle({ isSaved: false, topic: '  Photosynthesis  ', streamedTitle: 'Photosynthesis overview' })).toBe('Photosynthesis');
});
