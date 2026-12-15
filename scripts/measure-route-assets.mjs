import { gzipSync } from 'node:zlib';

// Run against a production build (next start), before and after a change.
// This measures script payloads referenced by the initial HTML, not paint time.
const origin = new URL(process.argv[2] ?? 'http://localhost:3000');
const paths = ['/', '/library', '/community', '/login', '/faq', '/canvas', '/canvas?tour=mindscape'];
const assetSizes = new Map();

async function read(path) {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(path + ': HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

async function size(path) {
  if (!assetSizes.has(path)) {
    assetSizes.set(path, read(path).then(bytes => ({ decoded: bytes.length, gzip: gzipSync(bytes).length })));
  }
  return assetSizes.get(path);
}

for (const path of paths) {
  const html = await read(path);
  const assets = new Set([...html.toString().matchAll(/(?:src|href)="([^"]+\.js(?:\?[^"]*)?)"/g)]
    .map(match => match[1].replaceAll('&amp;', '&')).filter(asset => asset.startsWith('/_next/static/')));
  if (!assets.size) throw new Error(path + ': no initial scripts found');
  const sizes = await Promise.all([...assets].map(size));
  console.log(JSON.stringify({
    path,
    scripts: assets.size,
    decodedBytes: sizes.reduce((sum, asset) => sum + asset.decoded, 0),
    gzipBytes: sizes.reduce((sum, asset) => sum + asset.gzip, 0),
  }));
}
