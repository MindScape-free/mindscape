const CLOUDFLARE_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const MAX_PROVIDER_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export const CLEAN_IMAGE_MODEL = {
  id: 'flux-2-klein-4b',
  label: 'FLUX.2 Klein 4B',
  provider: 'Cloudflare Workers AI',
} as const;

type RendererConfig = { accountId: string; token: string };
type ImageInput = {
  prompt: string; width: number; height: number; style?: string;
  composition?: string; mood?: string; colorPalette?: string; lighting?: string;
};

export class ImageRenderError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function getImageRendererConfig(): RendererConfig | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  // Set this only for a verified Workers Free account. This is an operator acknowledgement, not a plan lookup.
  if (process.env.CLOUDFLARE_WORKERS_FREE_ONLY !== 'true' || !accountId || !/^[a-f0-9]{32}$/i.test(accountId) || !token) return null;
  return { accountId, token };
}

async function boundedBody(response: Response): Promise<Buffer> {
  if (!response.body) throw new ImageRenderError(502, 'INVALID_IMAGE', 'The renderer returned no image.');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PROVIDER_BYTES) {
        await reader.cancel().catch(() => {});
        throw new ImageRenderError(502, 'INVALID_IMAGE', 'The generated image is too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

function imageDataUrl(bytes: Buffer): string {
  const jpeg = bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if ((!jpeg && !png && !webp) || bytes.length > MAX_IMAGE_BYTES) {
    throw new ImageRenderError(502, 'INVALID_IMAGE', 'The renderer did not return a supported image.');
  }
  return 'data:image/' + (jpeg ? 'jpeg' : png ? 'png' : 'webp') + ';base64,' + bytes.toString('base64');
}

export async function renderCleanImage(config: RendererConfig, input: ImageInput): Promise<string> {
  const body = new FormData();
  const details = [input.style, input.composition, input.mood, input.colorPalette, input.lighting]
    .filter(value => value && value !== 'none');
  body.set('prompt', [
    input.prompt,
    details.length ? 'Visual direction: ' + details.join(', ') + '.' : '',
    'Unbranded artwork only. Do not include logos, watermarks, signatures, or text overlays.',
  ].filter(Boolean).join('\n'));
  body.set('width', String(input.width));
  body.set('height', String(input.height));
  const response = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' + config.accountId + '/ai/run/' + CLOUDFLARE_MODEL,
    { method: 'POST', body, headers: { Authorization: 'Bearer ' + config.token }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(40_000) },
  );
  if (!response.ok) {
    if (response.status === 400 && response.headers.get('content-type')?.includes('application/json')) {
      const payload = await boundedBody(response)
        .then(bytes => JSON.parse(bytes.toString('utf8')) as { errors?: { code?: number }[] })
        .catch(() => null);
      if (Array.isArray(payload?.errors) && payload.errors.some(error => error?.code === 3030)) {
        throw new ImageRenderError(422, 'OUTPUT_FLAGGED', 'The image provider blocked this result. Try changing the scene or visual details in your prompt.');
      }
    } else {
      await response.body?.cancel().catch(() => {});
    }
    if (response.status === 402 || response.status === 429) {
      throw new ImageRenderError(429, 'PROVIDER_LIMIT', 'The free image service is at its limit or busy. Try again later.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new ImageRenderError(503, 'NOT_CONFIGURED', 'The image renderer connection needs attention.');
    }
    throw new ImageRenderError(503, 'UNAVAILABLE', 'The image renderer is unavailable. Try again later.');
  }
  const bytes = await boundedBody(response);
  if (response.headers.get('content-type')?.includes('application/json')) {
    let payload: { success?: boolean; result?: { image?: unknown }; image?: unknown };
    try {
      payload = JSON.parse(bytes.toString('utf8'));
    } catch {
      throw new ImageRenderError(502, 'INVALID_IMAGE', 'The renderer returned an unreadable response.');
    }
    const base64 = payload?.result?.image ?? payload?.image;
    if (payload?.success === false || typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new ImageRenderError(502, 'INVALID_IMAGE', 'The renderer did not return an image.');
    }
    return imageDataUrl(Buffer.from(base64, 'base64'));
  }
  return imageDataUrl(bytes);
}
