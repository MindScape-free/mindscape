import { fireEvent, render, screen, within } from '@testing-library/react';
import { TopicHeader } from '@/components/mind-map/topic-header';
import { createMockMindMapData } from '../helpers/test-data';

it.each(['single', 'multi'] as const)('shows live structure counts and working shortcuts in %s mode', mode => {
  const mindMap = createMockMindMapData({ mode, subTopics: [
    { name: 'First branch', icon: 'book', categories: [
      { name: 'One category', icon: 'book', subCategories: [{ name: 'First concept', description: 'One' }] },
      { name: 'Another category', icon: 'book', subCategories: [{ name: 'Second concept', description: 'Two' }, { name: 'Third concept', description: 'Three' }] },
    ] },
  ] });
  const open = jest.fn();
  render(<TopicHeader mindMap={mindMap} mindMapStack={[]} activeStackIndex={0} overview={{ images: { count: 1, open } }} />);
  const overview = within(screen.getByRole('region', { name: 'Map at a glance' }));
  expect(overview.getByText('Sub-topics').nextElementSibling).toHaveTextContent('1');
  expect(overview.getByText('Categories').nextElementSibling).toHaveTextContent('2');
  expect(overview.getByText('Concepts').nextElementSibling).toHaveTextContent('3');
  fireEvent.click(overview.getByRole('button', { name: 'Open Image Gallery: 1 images' }));
  expect(open).toHaveBeenCalledTimes(1);
});
