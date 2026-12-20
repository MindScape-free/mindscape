import type { Root, Nodes, Text } from 'mdast';

const YOUTUBE_EMBED_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);

function externalHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Preserve safe links; open legacy YouTube embeds on the normal watch page. */
export function getChatLinkHref(href?: string) {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed) return undefined;
  // Allow same-page anchors and relative paths (reject protocol-relative // and backslashes)
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('\\'))) {
    return trimmed;
  }
  const url = externalHttpUrl(trimmed);
  if (!url) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'mailto:' ? trimmed : undefined;
    } catch {
      return undefined;
    }
  }
  if (!YOUTUBE_EMBED_HOSTS.has(url.hostname)) return trimmed;
  const match = /^\/embed\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname);
  if (!match) return trimmed;
  const watch = new URL('https://www.youtube.com/watch');
  watch.searchParams.set('v', match[1]);
  const start = url.searchParams.get('start') || url.searchParams.get('t');
  if (start && /^\d+$/.test(start)) watch.searchParams.set('t', start);
  return watch.toString();
}

/** Unwrap linked thumbnails and turn old Markdown images into regular links. */
export function remarkChatMediaLinks() {
  return (tree: Root) => {
    const definitions = new Map(tree.children.flatMap(node => node.type === 'definition' ? [[node.identifier, node.url] as const] : []));

    function visit(node: Nodes, insideLink = false) {
      if (!('children' in node)) return;
      const children: Nodes[] = node.children;
      const inLink = insideLink || node.type === 'link' || node.type === 'linkReference';
      for (let i = 0; i < children.length; i++) {
        const item = children[i];
        if (item.type !== 'image' && item.type !== 'imageReference') {
          visit(item, inLink);
          continue;
        }
        const label: Text = { type: 'text', value: item.alt?.trim() || 'View image source' };
        const url = item.type === 'image' ? item.url : definitions.get(item.identifier);
        children[i] = inLink || !url || !externalHttpUrl(url)
          ? label
          : { type: 'link', url, children: [label] };
      }
    }

    visit(tree);
  };
}
