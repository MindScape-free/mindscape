import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MindMapTreeView } from '@/components/mind-map/mind-map-tree-view';
import { downloadBranchExport } from '@/lib/branch-export';
import { createMockMindMapData } from '../helpers/test-data';

jest.mock('@/lib/branch-export', () => ({ downloadBranchExport: jest.fn().mockResolvedValue(undefined) }));

it('downloads the visible branch snapshot, never notes or collapsed descendants', async () => {
    render(<MindMapTreeView data={createMockMindMapData()} />);
    const graph = within(screen.getByRole('region', { name: 'Connected branches' }));
    fireEvent.click(graph.getByRole('button', { name: 'Expand Machine Learning' }));
    fireEvent.click(graph.getByRole('button', { name: 'Supervised Learning' }));
    expect(screen.getByRole('complementary', { name: 'Selected card details' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Download branches' }), { key: 'Enter' });
    const png = await screen.findByRole('menuitem', { name: 'PNG (.png)' });
    expect(screen.getAllByRole('menuitem').map(item => item.textContent?.trim())).toEqual([
        'PDF (.pdf)', 'PNG (.png)', 'PowerPoint (.pptx)',
    ]);
    fireEvent.click(png);
    await waitFor(() => expect(downloadBranchExport).toHaveBeenCalledTimes(1));
    const [nodes, format] = jest.mocked(downloadBranchExport).mock.calls[0];
    expect(format).toBe('png');
    expect(nodes.some(node => node.label === 'Supervised Learning')).toBe(true);
    expect(nodes.some(node => node.label === 'Linear Regression')).toBe(false);
    expect(nodes.every(node => Object.keys(node).sort().join() === 'id,label,parentId,tone')).toBe(true);
});
