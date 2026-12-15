import { collectDatabasePages } from '@/lib/database-pages';

it('does not silently truncate when the server returns smaller pages than requested', async () => {
    const read = jest.fn().mockResolvedValueOnce({ data: [1, 2] })
        .mockResolvedValueOnce({ data: [3] }).mockResolvedValueOnce({ data: [] });
    await expect(collectDatabasePages(read, 50)).resolves.toEqual([1, 2, 3]);
    expect(read.mock.calls).toEqual([[0, 50], [2, 50], [3, 50]]);
});

it('rejects partial data when a later database request fails', async () => {
    const read = jest.fn().mockResolvedValueOnce({ data: [1] })
        .mockResolvedValueOnce({ data: null, error: new Error('Unavailable') });
    await expect(collectDatabasePages(read)).rejects.toThrow('Unavailable');
});

it('discards outstanding results after cancellation', async () => {
    const controller = new AbortController();
    const read = jest.fn(async () => {
        controller.abort();
        return { data: [1], error: null };
    });
    await expect(collectDatabasePages(read, 50, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(read).toHaveBeenCalledTimes(1);
});

it('uses the total from the first response without making a trailing empty request', async () => {
    const read = jest.fn().mockResolvedValueOnce({ data: [1, 2], count: 3 })
        .mockResolvedValueOnce({ data: [3] });
    await expect(collectDatabasePages(read, 50)).resolves.toEqual([1, 2, 3]);
    expect(read.mock.calls).toEqual([[0, 50], [2, 50]]);
});
