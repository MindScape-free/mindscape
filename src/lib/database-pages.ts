/** Read bounded, deterministically ordered pages without treating an error as the end. */
export async function* readDatabasePages<T>(
    read: (offset: number, size: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
    size = 200,
    signal?: AbortSignal,
): AsyncGenerator<T[]> {
    let offset = 0;
    while (true) {
        signal?.throwIfAborted();
        const { data, error } = await read(offset, size);
        signal?.throwIfAborted();
        if (error) throw error;
        if (!data?.length) return;
        yield data;
        offset += data.length;
    }
}

export async function collectDatabasePages<T>(
    read: Parameters<typeof readDatabasePages<T>>[0],
    size?: number,
    signal?: AbortSignal,
): Promise<T[]> {
    const all: T[] = [];
    for await (const page of readDatabasePages(read, size, signal)) all.push(...page);
    return all;
}
