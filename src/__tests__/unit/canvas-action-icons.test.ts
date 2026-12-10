import { CanvasActionIcon } from '@/components/mind-map/canvas-action-icons';

it('assigns a unique glyph to each distinct Canvas and Chat action', () => {
  const icons = Object.values(CanvasActionIcon);
  expect(new Set(icons).size).toBe(icons.length);
});
