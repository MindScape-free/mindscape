
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { NestedMapsDialog } from '@/components/nested-maps-dialog';
import { resolveNestedMaps } from '@/lib/nested-maps-group';
import type { NestedExpansionItem } from '@/types/mind-map';
import { createMockMindMapData } from '../helpers/test-data';

const map = (id: string, topic: string, parentMapId?: string) => createMockMindMapData({ id, topic, parentMapId });
const root = map('root', 'Main map');
const child = map('child', 'Shared title', 'root');
const sibling = map('sibling', 'Shared title', 'root');
const grandchild = map('grandchild', 'More on the first branch', 'child');
const stranger = map('other', 'Other map');
const entry = (data: ReturnType<typeof map>): NestedExpansionItem => ({
  id: data.id, parentMapId: data.parentMapId, parentName: '', topic: data.topic,
  icon: 'network', createdAt: 0, depth: 1, subCategories: [], fullData: data,
});

it('keeps siblings with identical titles and shows their real hierarchy even when a child is open', () => {
  const group = resolveNestedMaps({ current: child, stack: [root, child], root, local: [], saved: [entry(child), entry(sibling), entry(grandchild), entry(stranger)] });
  expect(group.main.id).toBe(root.id);
  expect(group.entries.map(({ id, parentMapId, depth }) => [id, parentMapId, depth])).toEqual([
    ['child', 'root', 1], ['grandchild', 'child', 2], ['sibling', 'root', 1],
  ]);
  expect(group.activeId).toBe(child.id);
});

it('uses locally known parents before the hierarchy fetch finishes and never shows another family', () => {
  const group = resolveNestedMaps({
    current: child, stack: [root, child, sibling, grandchild], local: [],
    root: stranger, saved: [entry(map('elsewhere', 'Unrelated sub-map', 'other'))],
  });
  expect(group.main.id).toBe(root.id);
  expect(group.entries.map(item => item.id)).toEqual(['child', 'grandchild', 'sibling']);
  const unresolved = resolveNestedMaps({ current: child, stack: [], local: [], root: stranger });
  expect(unresolved.mainKnown).toBe(false);
  expect(unresolved.entries).toHaveLength(0);
});

it('opens the main map and searches across sub-maps without sending prompts or writing data', () => {
  const group = resolveNestedMaps({ current: child, stack: [root, child, sibling, grandchild], local: [] });
  const onOpen = jest.fn(), onClose = jest.fn(), onDelete = jest.fn();
  render(<NestedMapsDialog isOpen onClose={onClose} group={group} onOpenMap={onOpen} onDelete={onDelete} />);
  expect(screen.getByRole('dialog', { name: 'Nested Maps' })).toBeInTheDocument();
  expect(screen.getByText('3 sub-maps')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search sub-maps' }), { target: { value: 'More on' } });
  const tree = screen.getByRole('list', { name: 'Map family' });
  expect(within(tree).getByRole('button', { name: /More on the first branch Level 2/ })).toBeInTheDocument();
  expect(within(tree).getAllByRole('button', { name: /Shared title Level 1/ })).toHaveLength(1);
  fireEvent.click(within(tree).getByRole('button', { name: 'Main map Main map' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open map' }));
  expect(onOpen).toHaveBeenCalledWith(root, root.id);
  expect(onDelete).not.toHaveBeenCalled();
});

it('reveals the selected action card inside the narrow dialog, even on a repeated selection', async () => {
  const media = jest.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: query === '(prefers-reduced-motion: reduce)',
  }) as MediaQueryList);
  try {
    const group = resolveNestedMaps({ current: root, stack: [root, child], local: [] });
    render(<NestedMapsDialog isOpen onClose={jest.fn()} group={group} onOpenMap={jest.fn()} />);
    const diagram = screen.getByRole('region', { name: 'Nested Maps diagram' });
    const body = diagram.closest('.overflow-y-auto')!;
    const scrollTo = jest.fn();
    Object.defineProperty(body, 'scrollTo', { value: scrollTo });
    expect(screen.getByRole('region', { name: 'Actions for Main map' })).toHaveClass('hidden', 'lg:block');
    const node = within(diagram).getByRole('button', { name: 'Shared title Level 1' });
    fireEvent.click(node);
    const card = screen.getByRole('region', { name: 'Actions for Shared title' });
    expect(card).not.toHaveClass('hidden');
    expect(within(card).getByRole('button', { name: 'Open map' })).toBeEnabled();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' }));
    fireEvent.click(node);
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(2));
  } finally {
    media.mockRestore();
  }
});

it('has a compact empty state with the actual Generate sub-map action name', () => {
  const group = resolveNestedMaps({ current: root, stack: [], local: [] });
  render(<NestedMapsDialog isOpen onClose={jest.fn()} group={group} />);
  expect(screen.getByRole('heading', { name: 'No sub-maps yet' })).toBeInTheDocument();
  expect(screen.getByText(/Choose Generate sub-map/)).toBeInTheDocument();
});

it('offers retry after a lookup failure without claiming the family is empty', () => {
  const group = resolveNestedMaps({ current: root, stack: [], local: [] });
  const retry = jest.fn();
  render(<NestedMapsDialog isOpen onClose={jest.fn()} group={group} onRetryHierarchy={retry} />);
  expect(screen.queryByRole('heading', { name: 'No sub-maps yet' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry loading sub-maps' }));
  expect(retry).toHaveBeenCalledTimes(1);
});

it('lights only the selected route and keeps Current independent of selection', async () => {
  const group = resolveNestedMaps({ current: child, stack: [root, child, sibling, grandchild], local: [] });
  const onOpen = jest.fn(), onExplain = jest.fn(), onDelete = jest.fn(), onClose = jest.fn();
  render(<NestedMapsDialog isOpen onClose={onClose} group={group} onOpenMap={onOpen} onExplainInChat={onExplain} onDelete={onDelete} />);
  const diagram = screen.getByRole('region', { name: 'Nested Maps diagram' });
  const edge = (id: string) => diagram.querySelector('[data-to="' + id + '"]');
  const card = (id: string) => diagram.querySelector('[data-map-id="' + id + '"] button')!;
  const muted = edge('child')?.getAttribute('style');
  expect(muted).toContain('muted-foreground');
  expect(edge('grandchild')).toHaveAttribute('style', muted);
  expect(edge('sibling')).toHaveAttribute('style', muted);
  expect(edge('grandchild')?.getAttribute('d')).toContain(' C ');
  expect(card('child')).toHaveAttribute('aria-current', 'true');
  expect(card('child')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: 'Back to Canvas' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Delete sub-map' })).not.toBeInTheDocument();
  expect(screen.getByText('Sub-maps still attached')).toBeInTheDocument();
  expect(screen.getByText(/Remove the 1 sub-map/)).toBeInTheDocument();
  fireEvent.click(card('grandchild'));
  expect(edge('child')?.getAttribute('style')).not.toBe(muted);
  expect(edge('grandchild')?.getAttribute('style')).not.toBe(muted);
  expect(edge('sibling')).toHaveAttribute('style', muted);
  expect(card('child')).toHaveAttribute('aria-current', 'true');
  expect(screen.queryByRole('navigation', { name: 'Path to selected map' })).not.toBeInTheDocument();
  for (const name of ['Parent map', 'First child', 'Copy map path', 'Previous sibling', 'Next sibling']) {
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  }
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Explain connection' }));
  expect(onExplain).toHaveBeenCalledWith(expect.stringContaining('parent map "Shared title"'));
  fireEvent.click(card('grandchild'));
  fireEvent.click(screen.getByRole('button', { name: 'Delete sub-map' }));
  const confirmation = screen.getByRole('region', { name: 'Confirm sub-map deletion' });
  expect(confirmation).toHaveTextContent('More on the first branch');
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Delete permanently' }));
  await waitFor(() => expect(onDelete).toHaveBeenCalledWith('grandchild'));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Confirm sub-map deletion' })).not.toBeInTheDocument());
});

it('offers Back to Canvas and named deletion for the current leaf only to an owner', async () => {
  const group = resolveNestedMaps({ current: grandchild, stack: [root, child, sibling, grandchild], local: [] });
  const onClose = jest.fn(), onDelete = jest.fn();
  const { rerender } = render(<NestedMapsDialog isOpen onClose={onClose} group={group} />);
  expect(screen.queryByRole('button', { name: 'Delete sub-map' })).not.toBeInTheDocument();
  rerender(<NestedMapsDialog isOpen onClose={onClose} group={group} onDelete={onDelete} />);
  fireEvent.click(screen.getByRole('button', { name: 'Back to Canvas' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Delete sub-map' }));
  const confirmation = screen.getByRole('region', { name: 'Confirm sub-map deletion' });
  expect(confirmation).toHaveTextContent('More on the first branch');
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Delete permanently' }));
  await waitFor(() => expect(onDelete).toHaveBeenCalledWith('grandchild'));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Confirm sub-map deletion' })).not.toBeInTheDocument());
});

it('keeps the selected leaf in Nested Maps when deletion fails or is cancelled', async () => {
  const group = resolveNestedMaps({ current: root, stack: [root, child, sibling, grandchild], local: [] });
  const onClose = jest.fn();
  const onDelete = jest.fn().mockRejectedValue(new Error('Try again after reloading.'));
  render(<NestedMapsDialog isOpen onClose={onClose} group={group} onDelete={onDelete} />);
  fireEvent.click(screen.getByRole('button', { name: /More on the first branch Level 2/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete sub-map' }));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Try again after reloading.');
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('region', { name: 'Actions for More on the first branch' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete sub-map' })).toBeEnabled();
});
