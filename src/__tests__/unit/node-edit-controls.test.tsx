import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NodeEditDialog, NodeEditMenu } from '@/components/mind-map/node-edit-controls';
import { previewMindMapNodeEdit } from '@/app/actions/node-edits';

jest.mock('@/app/actions/node-edits', () => ({ previewMindMapNodeEdit: jest.fn() }));

const nodeId = '275a397e-e292-4e99-810f-4d51e8c42b31';
const mapId = '12e1c315-fda1-49fe-985a-2ea3518d6a18';
const preview = {
  token: 'fixture',
  name: 'Planets',
  kind: 'Category' as const,
  linked: [{ id: 'child', title: 'Orbits' }],
  uncertain: false,
  descendantNodes: 2,
};

beforeEach(() => jest.clearAllMocks());

test('only owners see the menu; generating more is available on parent nodes only', () => {
  const edit = jest.fn();
  const { rerender } = render(<NodeEditMenu nodeId={nodeId} extend />);
  expect(screen.queryByRole('button', { name: 'Edit node' })).not.toBeInTheDocument();
  rerender(<NodeEditMenu nodeId={nodeId} onEdit={edit} />);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Edit node' }), { key: 'Enter' });
  expect(screen.queryByRole('menuitem', { name: 'Generate more nodes' })).not.toBeInTheDocument();
  rerender(<NodeEditMenu nodeId={nodeId} onEdit={edit} extend />);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Generate more nodes' }));
  expect(edit).toHaveBeenCalledWith(nodeId, 'extend');
});

test.each([false, true])('asks before deletion and keeps linked sub-maps by default: %s', async remove => {
  const request = { nodeId, mapId, operation: 'delete' as const };
  const confirm = jest.fn(async () => undefined);
  const close = jest.fn();
  jest.mocked(previewMindMapNodeEdit).mockResolvedValue({ preview });
  render(<NodeEditDialog previewEdit={previewMindMapNodeEdit} request={request} onConfirm={confirm} onClose={close} />);
  expect(await screen.findByText('Orbits')).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Keep in Nested Maps' })).toBeChecked();
  expect(confirm).not.toHaveBeenCalled();
  if (remove) fireEvent.click(screen.getByRole('radio', { name: 'Delete these sub-maps too' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete node' }));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(confirm).toHaveBeenCalledWith(request, preview, remove);
});

test('describes a blocked edit without showing a disabled destructive action', async () => {
  jest.mocked(previewMindMapNodeEdit).mockResolvedValue({ error: 'The database update is missing.' });
  render(<NodeEditDialog previewEdit={previewMindMapNodeEdit} request={{ mapId, nodeId, operation: 'delete' }} onConfirm={jest.fn()} onClose={jest.fn()} />);
  expect(await screen.findByRole('heading', { name: 'Node editing unavailable' })).toBeInTheDocument();
  expect(screen.getByText('Nothing was changed.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete node' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled();
});

test('opening Edit does not swallow the next Canvas click', async () => {
  const canvasClick = jest.fn();
  render(<><NodeEditMenu nodeId={nodeId} onEdit={jest.fn()} /><button onClick={canvasClick}>Select another node</button></>);
  const canvasButton = screen.getByRole('button', { name: 'Select another node' });
  fireEvent.keyDown(screen.getByRole('button', { name: 'Edit node' }), { key: 'Enter' });
  expect(screen.getByRole('menuitem', { name: 'Delete node' })).toBeInTheDocument();
  expect(document.body.style.pointerEvents).not.toBe('none');
  await waitFor(() => {
    fireEvent.pointerDown(canvasButton, { pointerType: 'mouse' });
    expect(screen.queryByRole('menuitem', { name: 'Delete node' })).not.toBeInTheDocument();
  });
  fireEvent.click(canvasButton);
  expect(canvasClick).toHaveBeenCalledTimes(1);
});
