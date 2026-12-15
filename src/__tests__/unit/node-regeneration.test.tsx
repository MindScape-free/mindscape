import { canOfferNodeEdit } from '@/lib/node-edits';
import { getAccordionSubTopicId } from '@/lib/mind-map-expansion';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MindMapAccordion } from '@/components/mind-map/mind-map-accordion';
import { MindMapTreeView } from '@/components/mind-map/mind-map-tree-view';
import { TooltipProvider } from '@/components/ui/tooltip';
import { createMockMindMapData } from '../helpers/test-data';
import type { MultiMindMapData, SingleMindMapData } from '@/types/mind-map';
import type { NodeRegeneration } from '@/components/mind-map/node-regeneration';

jest.mock('@/app/actions/node-edits', () => ({ previewMindMapNodeEdit: jest.fn() }));

const ids = {
  topic: '0ddd62ff-63a3-4b4e-a3d3-387317922995',
  category: 'f6d678dd-ebf0-44a5-becd-a89814d7b91b',
  concept: '0197bc6d-a20c-40b1-888b-46448ad0d84c',
  sibling: '18b7ecca-0612-4840-b9ff-0913a768b6c0',
};
const data: SingleMindMapData = {
  ...createMockMindMapData(),
  mode: 'single',
  subTopics: [
    { id: ids.topic, name: 'First branch', icon: 'star', insight: 'Insight', categories: [{
      id: ids.category, name: 'First category', icon: 'star', insight: 'Insight', subCategories: [
        { id: ids.concept, name: 'First concept', description: 'Original branch notes' },
      ],
    }] },
    { id: ids.sibling, name: 'Other branch', icon: 'star', categories: [] },
  ],
};
function Explore({ job, mapData = data, mayEdit = true }: { job?: NodeRegeneration; mapData?: SingleMindMapData | MultiMindMapData; mayEdit?: boolean }) {
  return <TooltipProvider>
    <MindMapAccordion mindMap={mapData} mainTopic={data.topic} nodeRegeneration={job} onEditNode={mayEdit ? jest.fn() : undefined}
      openSubTopics={mapData.subTopics.map((topic, index) => getAccordionSubTopicId(topic, index))} setOpenSubTopics={jest.fn()} openCategories={[ids.category]} setOpenCategories={jest.fn()}
      onGenerateNewMap={jest.fn()} onExplainInChat={jest.fn()} onStartQuiz={jest.fn()} generatingNode={null}
      nestedExpansions={[]} onPracticeClick={jest.fn()} onGenerateImage={jest.fn()} onSubCategoryClick={jest.fn()} />
  </TooltipProvider>;
}

test('Explore shows placeholders only inside the regenerating category and restores the old notes when it stops', () => {
  const { rerender } = render(<Explore job={{ nodeId: ids.category, name: 'First category' }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Regenerating First category');
  expect(screen.queryByText('Original branch notes')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Q&A for Other branch' })).toBeEnabled();
  rerender(<Explore />);
  expect(screen.queryByText('Regenerating First category…')).not.toBeInTheDocument();
  expect(screen.getByText('Original branch notes')).toBeVisible();
});

test('Branch View marks the same branch without blocking navigation to another node', () => {
  render(<MindMapTreeView data={data} collapsedNodes={new Set<string>()} nodeRegeneration={{ nodeId: ids.topic, name: 'First branch' }} />);
  const graph = within(screen.getByRole('region', { name: 'Connected branches' }));
  expect(graph.getByRole('button', { name: 'First category, regenerating' })).toBeDisabled();
  fireEvent.click(graph.getByRole('button', { name: 'First branch, regenerating' }));
  const details = within(screen.getByRole('complementary', { name: 'Selected card details' }));
  expect(details.getByRole('status')).toHaveTextContent('Regenerating First branch');
  fireEvent.click(graph.getByRole('button', { name: 'Other branch' }));
  expect(details.getByRole('heading', { name: 'Other branch' })).toBeVisible();
  expect(details.queryByRole('status')).not.toBeInTheDocument();
});

const normalizedActionNames = (group: HTMLElement) => within(group).getAllByRole('button').map(button =>
  (button.getAttribute('aria-label') ?? button.textContent ?? '').replace(/^(Start )?quiz.*$/i, 'Quiz').replace(/ for .*| about .*/, '')
);

test('shared actions keep the same visual and keyboard sequence on every Explore node level', () => {
  render(<Explore />);
  const filter = (names: string[]) => names.filter(name => ['Generate sub-map', 'Q&A', 'Quiz', 'Ask in Chat', 'Edit node'].includes(name));
  const expected = ['Generate sub-map', 'Q&A', 'Quiz', 'Ask in Chat', 'Edit node'];
  expect(filter(normalizedActionNames(screen.getAllByRole('group', { name: 'Sub-topic actions' })[0]))).toEqual(expected);
  expect(filter(normalizedActionNames(screen.getByRole('group', { name: 'Category actions' })))).toEqual(expected);
  expect(filter(normalizedActionNames(screen.getByRole('group', { name: 'Concept actions' })))).toEqual(expected);
});

test('an older sub-topic with no generated insight still shows a clearly labeled overview', () => {
  const oldData = { ...data, subTopics: data.subTopics.map(topic => ({ ...topic, id: undefined, insight: undefined })) };
  render(<Explore mapData={oldData} />);
  fireEvent.click(screen.getByRole('button', { name: 'Toggle insights for First branch' }));
  expect(screen.getByText('Branch overview')).toBeVisible();
  expect(screen.getByText('Covers First category.')).toBeVisible();
  expect(screen.queryByText('Strategic Insight')).not.toBeInTheDocument();
});


test.each(['single', 'multi'] as const)('the owner sees Edit node in Explore and Branch View for %s', mode => {
  const map: SingleMindMapData | MultiMindMapData = { ...data, mode, userId: 'owner', id: ids.sibling };
  const canEdit = canOfferNodeEdit(map, 'owner', false);
  const { unmount } = render(<Explore mapData={map} mayEdit={canEdit} />);
  for (const name of ['Sub-topic actions', 'Category actions', 'Concept actions']) {
    expect(within(screen.getAllByRole('group', { name })[0]).getByRole('button', { name: 'Edit node' })).toBeEnabled();
  }
  unmount();
  const onEdit = jest.fn();
  render(<MindMapTreeView data={map} collapsedNodes={new Set<string>()} onEditNode={canEdit ? onEdit : undefined} />);
  const branches = within(screen.getByRole('region', { name: 'Connected branches' }));
  fireEvent.click(branches.getByRole('button', { name: 'First category' }));
  const detail = within(screen.getByRole('complementary', { name: 'Selected card details' }));
  fireEvent.keyDown(detail.getByRole('button', { name: 'Edit node' }), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Regenerate node' }));
  expect(onEdit).toHaveBeenCalledWith(ids.category, 'regenerate');
});

test('the menu is available on an owner draft but not a read-only view or another user’s map', () => {
  const draft = { ...data, id: undefined, userId: 'owner', canvasDraftId: ids.sibling };
  expect(canOfferNodeEdit(draft, 'owner', false)).toBe(true);
  expect(canOfferNodeEdit(draft, 'owner', true)).toBe(false);
  expect(canOfferNodeEdit(draft, 'visitor', false)).toBe(false);
  render(<Explore mapData={draft} mayEdit={canOfferNodeEdit(draft, undefined, false)} />);
  expect(screen.queryByRole('button', { name: 'Edit node' })).not.toBeInTheDocument();
});
