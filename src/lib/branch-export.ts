import {
    EXPORT_FONT_SIZE, EXPORT_LINE_HEIGHT, EXPORT_TEXT_INSET, fitBranchExport, layoutBranchExport,
    type BranchExportLayout, type BranchExportNode, type ExportCard,
} from './branch-export-layout';

export type BranchExportFormat = 'png' | 'pdf' | 'pptx';
const INK = '#f1f2fb';
const BACKGROUND = '#090b15';
const CARD = '#111421';
const ROOT = '#221937';
const FONT = '600 ' + EXPORT_FONT_SIZE + 'px Arial, sans-serif';

function contextFor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser could not prepare the branch diagram.');
    return context;
}

function prepareExport(nodes: readonly BranchExportNode[]) {
    const sample = document.createElement('canvas');
    sample.width = sample.height = 1;
    const context = contextFor(sample);
    context.font = FONT;
    const tokens = getComputedStyle(document.documentElement);
    const tones = new Map<string, string>();
    function resolveTone(tone: string) {
        const known = tones.get(tone);
        if (known) return known;
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = '#9a6aff';
        context.fillStyle = tone.replace(/var\((--[\w-]+)\)/g, (_, token: string) => tokens.getPropertyValue(token).trim());
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        const hex = '#' + [r, g, b].map(value => value.toString(16).padStart(2, '0')).join('');
        tones.set(tone, hex);
        return hex;
    }
    return layoutBranchExport(nodes.map(node => ({ ...node, tone: resolveTone(node.tone) })), text => context.measureText(text).width);
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    const r = 12;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function connectorPoints(from: ExportCard, to: ExportCard) {
    const startX = from.x + from.width;
    const endX = to.x;
    return {
        startX, endX, midX: (startX + endX) / 2,
        startY: from.y + from.height / 2,
        endY: to.y + to.height / 2,
    };
}

function exportPng(layout: BranchExportLayout): Promise<Blob> {
    // Limit raster buffers for narrow/mobile devices and unusually deep maps.
    const pixelScale = Math.sqrt(12_000_000 / (layout.width * layout.height));
    const { width, height, scale } = fitBranchExport(layout, 4096, 4096, Math.min(2, pixelScale));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width);
    canvas.height = Math.ceil(height);
    const ctx = contextFor(canvas);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.lineCap = 'round';
    for (const { from, to } of layout.links) {
        const { startX, startY, endX, endY, midX } = connectorPoints(from, to);
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(midX, startY, midX, endY, endX, endY);
        ctx.strokeStyle = to.tone;
        ctx.lineWidth = 2.5;
        ctx.shadowBlur = 5;
        ctx.shadowColor = to.tone;
        ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.font = FONT;
    ctx.textBaseline = 'middle';
    for (const card of layout.cards) {
        roundedRect(ctx, card.x, card.y, card.width, card.height);
        ctx.fillStyle = card.parentId === undefined ? ROOT : CARD;
        ctx.fill();
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = card.tone;
        ctx.stroke();
        ctx.fillStyle = INK;
        const startY = card.y + card.height / 2 - (card.lines.length - 1) * EXPORT_LINE_HEIGHT / 2;
        card.lines.forEach((line, i) => ctx.fillText(line, card.x + EXPORT_TEXT_INSET, startY + i * EXPORT_LINE_HEIGHT));
    }
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
            // Release the backing store as soon as encoding completes.
            canvas.width = canvas.height = 1;
            if (blob) resolve(blob);
            else reject(new Error('This map is too large for an image on this device. Collapse a few branches or try PowerPoint.'));
        }, 'image/png');
    });
}

async function toPowerPoint(layout: BranchExportLayout) {
    const { default: PowerPoint } = await import('pptxgenjs');
    const deck = new PowerPoint();
    const maxInches = 48;
    const fit = fitBranchExport(layout, maxInches, maxInches, 1 / 90);
    const slideWidth = Math.max(3, fit.width);
    const slideHeight = Math.max(3, fit.height);
    const px = (value: number) => value * fit.scale;
    const x = (value: number) => px(value) + (slideWidth - fit.width) / 2;
    const y = (value: number) => px(value) + (slideHeight - fit.height) / 2;
    deck.defineLayout({ name: 'MindScape Branches', width: slideWidth, height: slideHeight });
    deck.layout = 'MindScape Branches';
    deck.title = layout.cards[0].label;
    const slide = deck.addSlide();
    slide.background = { color: BACKGROUND.slice(1) };
    for (const { from, to } of layout.links) {
        const { startX, startY, endX, endY, midX } = connectorPoints(from, to);
        const top = Math.min(startY, endY);
        const y1 = px(startY - top), y2 = px(endY - top);
        const width = px(endX - startX), controlX = px(midX - startX);
        // A native open Bézier path preserves the curve and stays editable.
        // PptxGenJS 3.12 supports custGeom at runtime but omits it from SHAPE_NAME.
        slide.addShape('custGeom' as Parameters<typeof slide.addShape>[0], {
            objectName: 'Branch connector',
            x: x(startX), y: y(top), w: width, h: px(Math.max(1, Math.abs(endY - startY))),
            points: [
                { x: 0, y: y1 },
                { x: width, y: y2, curve: { type: 'cubic', x1: controlX, y1, x2: controlX, y2 } },
            ],
            line: { color: to.tone.slice(1), width: 1.35 },
        });
    }
    for (const card of layout.cards) {
        const color = card.tone.slice(1);
        slide.addShape(deck.ShapeType.roundRect, {
            x: x(card.x), y: y(card.y), w: px(card.width), h: px(card.height),
            rectRadius: px(12), line: { color, width: 1 },
            fill: { color: (card.parentId === undefined ? ROOT : CARD).slice(1) },
        });
        // Native text and shapes remain editable in PowerPoint.
        slide.addText(card.lines.join('\n'), {
            x: x(card.x + EXPORT_TEXT_INSET), y: y(card.y), w: px(card.width - 2 * EXPORT_TEXT_INSET),
            h: px(card.height), fontFace: 'Arial', bold: true, fontSize: EXPORT_FONT_SIZE * 72 * fit.scale,
            color: INK.slice(1), margin: 0, valign: 'middle',
        });
    }
    const result = await deck.write({ outputType: 'blob', compression: true });
    if (!(result instanceof Blob)) throw new Error('The slide file could not be prepared.');
    return result;
}

export async function buildBranchExport(nodes: readonly BranchExportNode[], format: BranchExportFormat) {
    const layout = prepareExport(nodes);
    if (format === 'pptx') return toPowerPoint(layout);
    const png = await exportPng(layout);
    if (format === 'png') return png;
    const bytes = new Uint8Array(await png.arrayBuffer());
    const { jsPDF } = await import('jspdf');
    const { width, height } = fitBranchExport(layout, 12_000, 12_000, 0.75);
    const page = new jsPDF({ orientation: width > height ? 'landscape' : 'portrait', unit: 'pt', format: [width, height], compress: true });
    page.addImage(bytes, 'PNG', 0, 0, width, height);
    return page.output('blob');
}

export async function downloadBranchExport(nodes: readonly BranchExportNode[], format: BranchExportFormat) {
    const blob = await buildBranchExport(nodes, format);
    const topic = nodes.find(node => node.parentId === undefined)?.label ?? '';
    const basename = topic.replace(/[\u0000-\u001f<>:"/\\|?*]/g, '-').trim().slice(0, 100).replace(/[.\s]+$/u, '') || 'MindScape';
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = basename + '-branches.' + format;
    try {
        document.body.append(link);
        link.click();
    } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
    }
}
