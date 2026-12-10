/** @jest-environment node */
import JSZip from 'jszip';
import { fitBranchExport, layoutBranchExport } from '@/lib/branch-export-layout';
import { buildBranchExport } from '@/lib/branch-export';

const nodes = [
    { id: 'root', label: 'A & B', tone: '#9876ff' },
    { id: 'one', parentId: 'root', label: 'First < branch', tone: '#64f0cc' },
    { id: 'leaf', parentId: 'one', label: 'Visible concept', tone: '#64f0cc' },
    { id: 'two', parentId: 'root', label: 'A different branch', tone: '#ffc377' },
];

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4XmOoMPrwHwAFWgKapo7TVgAAAABJRU5ErkJggg==', 'base64');
const fillText = jest.fn();
const context = {
    clearRect: jest.fn(), fillRect: jest.fn(), scale: jest.fn(),
    beginPath: jest.fn(), moveTo: jest.fn(), arcTo: jest.fn(), closePath: jest.fn(),
    bezierCurveTo: jest.fn(), stroke: jest.fn(), fill: jest.fn(), fillText,
    getImageData: () => ({ data: [125, 78, 229, 255] }),
    measureText: (text: string) => ({ width: Array.from(text).length * 9 }),
};

beforeAll(() => {
    Object.defineProperty(globalThis, 'document', { configurable: true, value: {
        documentElement: {},
        createElement: () => ({
            width: 1, height: 1, getContext: () => context,
            toBlob: (resolve: (blob: Blob) => void) => resolve(new Blob([new Uint8Array(pixel)], { type: 'image/png' })),
        }),
    } });
    Object.defineProperty(globalThis, 'getComputedStyle', { configurable: true, value: () => ({
        getPropertyValue: () => '',
    }) });
});
afterAll(() => {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'getComputedStyle');
});

it('fits branch lengths, wraps long labels and never clips visible nodes', () => {
    const word = 'A'.repeat(140);
    const layout = layoutBranchExport([...nodes, { id: 'long', parentId: 'one', label: word, tone: '#654321' }], x => x.length * 9);
    const long = layout.cards.find(x => x.id === 'long')!;
    expect(long.lines.join('')).toBe(word);
    expect(long.lines.length).toBeGreaterThan(2);
    expect(layout.links).toHaveLength(4);
    for (const card of layout.cards) {
        expect(card.x + card.width).toBeLessThan(layout.width);
        expect(card.y + card.height).toBeLessThan(layout.height);
    }
    const fit = fitBranchExport(layout, 450, 300);
    expect(fit.width).toBeLessThanOrEqual(450);
    expect(fit.height).toBeLessThanOrEqual(300);
    expect(fit.width / fit.height).toBeCloseTo(layout.width / layout.height);
    expect(layoutBranchExport(nodes.slice(0, 1), s => s.length).width).toBeLessThan(layout.width);
    expect(() => layoutBranchExport([...nodes, { id: 'orphan', parentId: 'missing', label: 'Orphan', tone: '#654321' }], x => x.length))
        .toThrow(/disconnected/i);
});

it('writes PNG and PDF signatures and draws only the supplied labels', async () => {
    fillText.mockClear();
    const png = await buildBranchExport(nodes, 'png');
    expect(png.type).toBe('image/png');
    expect(Buffer.from(await png.arrayBuffer()).subarray(0, 8)).toEqual(pixel.subarray(0, 8));
    expect(fillText.mock.calls.map(call => call[0])).toEqual(nodes.map(node => node.label));
    const pdf = await buildBranchExport(nodes, 'pdf');
    expect(Buffer.from(await pdf.arrayBuffer()).toString('ascii', 0, 5)).toBe('%PDF-');
});

it('packs editable PowerPoint boxes and native Bézier curves for rising, falling, and level branches', async () => {
    const file = await buildBranchExport(nodes, 'pptx');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const xml = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(xml).toContain('A &amp; B');
    expect(xml).toContain('First &lt; branch');
    expect(xml).toContain('Visible concept');
    expect(xml).toContain('prst="roundRect"');
    expect(xml).not.toContain('prst="line"');
    const paths = [...xml.matchAll(/<a:path w="(\d+)" h="(\d+)"><a:moveTo>(.*?)<\/a:moveTo><a:cubicBezTo>([\s\S]*?)<\/a:cubicBezTo><\/a:path>/g)];
    expect(paths).toHaveLength(nodes.length - 1);
    const slopes = paths.map(([, w, h, start, curve]) => {
        const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = [...(start + curve).matchAll(/<a:pt x="(\d+)" y="(\d+)"/g)]
            .map(([, x, y]) => [Number(x), Number(y)]);
        expect(x0).toBe(0);
        expect(x3).toBe(Number(w));
        expect(x1).toBe(x2);
        expect(x1).toBeCloseTo(x3 / 2, 0);
        expect(y0).toBe(y1);
        expect(y2).toBe(y3);
        expect(Math.max(y0, y3)).toBeLessThanOrEqual(Number(h));
        return Math.sign(y3 - y0);
    });
    expect(slopes.sort()).toEqual([-1, 0, 1]);
    expect(xml).not.toContain('<p:pic>');
});
