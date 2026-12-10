import type { Root } from 'mdast';
import { getChatLinkHref, remarkChatMediaLinks } from '@/components/chat/remark-chat-media-links';

it('turns image Markdown into a labelled external link without nesting an existing link', () => {
  const image = { type: 'image' as const, url: 'https://upload.wikimedia.org/test.jpg', alt: 'Flame structure' };
  const outer = 'https://commons.wikimedia.org/wiki/File:Test.jpg';
  const tree: Root = { type: 'root', children: [{ type: 'paragraph', children: [image, { type: 'link', url: outer, children: [image] }] }] };
  remarkChatMediaLinks()(tree);
  expect(tree.children[0]).toMatchObject({ children: [
    { type: 'link', url: image.url, children: [{ type: 'text', value: 'Flame structure' }] },
    { type: 'link', url: outer, children: [{ type: 'text', value: 'Flame structure' }] },
  ] });
});

it('converts remote references, but never turns local or inline image data into links', () => {
  const tree: Root = { type: 'root', children: [
    { type: 'definition', identifier: 'source', url: 'https://example.org/image' },
    { type: 'paragraph', children: [
      { type: 'imageReference', identifier: 'source', referenceType: 'full', alt: 'Study image' },
      { type: 'image', url: 'data:image/png;base64,abc', alt: 'Inline image' },
      { type: 'image', url: '/placeholder.png' },
    ] },
  ] };
  remarkChatMediaLinks()(tree);
  expect(tree.children[1]).toMatchObject({ children: [
    { type: 'link', url: 'https://example.org/image' },
    { type: 'text', value: 'Inline image' },
    { type: 'text', value: 'View image source' },
  ] });
});

it('turns a real YouTube embed into a watch link and preserves regular links', () => {
  expect(getChatLinkHref('https://www.youtube-nocookie.com/embed/abcdefghijk?start=42')).toBe('https://www.youtube.com/watch?v=abcdefghijk&t=42');
  const lookalike = 'https://youtube.com.example.org/embed/abcdefghijk';
  expect(getChatLinkHref(lookalike)).toBe(lookalike);
  const search = 'https://www.youtube.com/results?search_query=flame+plasma';
  expect(getChatLinkHref(search)).toBe(search);
  expect(getChatLinkHref(undefined)).toBeUndefined();
});
