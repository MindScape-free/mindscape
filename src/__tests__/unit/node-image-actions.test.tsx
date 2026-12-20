import { fireEvent, render, screen, within } from '@testing-library/react';
import { LeafNodeCard } from '@/components/mind-map/leaf-node-card';
import { MindMapTreeView } from '@/components/mind-map/mind-map-tree-view';
import { TooltipProvider } from '@/components/ui/tooltip';
import { createMockMindMapData, mockSubTopics } from '../helpers/test-data';

const node = mockSubTopics[0].categories[0].subCategories[0];

it('exposes Generate image on a concept card without opening the node itself', () => {
  const onGenerateImage = jest.fn();
  const onSubCategoryClick = jest.fn();
  render(
    <TooltipProvider>
      <LeafNodeCard node={node} nodeId="linear" chatAncestors={["Machine Learning"]} contextPath="Supervised Learning"
        onGenerateImage={onGenerateImage} onSubCategoryClick={onSubCategoryClick}
        onGenerateNewMap={jest.fn()} onExplainInChat={jest.fn()} onPracticeClick={jest.fn()}
        onStartQuiz={jest.fn()} isGeneratingMap={false} />
    </TooltipProvider>
  );
  const actionGroup = screen.getByRole('group', { name: 'Concept actions' });
  const card = actionGroup.closest('.clay-card');
  expect(card).toBeInTheDocument();
  expect(card?.querySelector('.clay-icon-bubble')).toBeInTheDocument();
  const actions = within(actionGroup);
  expect(actions.getAllByRole('button')).toHaveLength(7);
  expect(actions.getByRole('button', { name: 'View details' })).toBeInTheDocument();
  fireEvent.click(actions.getByRole('button', { name: 'Generate image for Linear Regression' }));
  expect(onGenerateImage).toHaveBeenCalledWith(node);
  expect(onSubCategoryClick).not.toHaveBeenCalled();
});

it('opens Generate image from a Branch View concept with its own description', () => {
  const onGenerateImage = jest.fn();
  const data = createMockMindMapData();
  render(<MindMapTreeView data={data} collapsedNodes={new Set()}
    onGenerateNewMap={jest.fn()} onGenerateImage={onGenerateImage} />);
  fireEvent.click(screen.getByRole('button', { name: 'Linear Regression' }));
  const details = screen.getByRole('complementary', { name: 'Selected card details' });
  expect(within(details).getByText(node.description)).toBeInTheDocument();
  fireEvent.click(within(details).getByRole('button', { name: 'Generate image' }));
  expect(onGenerateImage).toHaveBeenCalledWith(node.name, node.description);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
