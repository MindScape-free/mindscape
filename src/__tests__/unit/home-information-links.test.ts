/** @jest-environment node */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import HomePage from '@/app/page';
import MindMapGenerator from '@/app/use-cases/ai-mind-map-generator/page';
import VisualLearning from '@/app/use-cases/visual-learning-tool/page';
import nextConfig from '../../../next.config';

jest.mock('@/app/HomeClient', () => ({ __esModule: true, default: () => null }));

it('keeps the homepage disclosure and its links without the standalone About page', async () => {
  const markup = renderToStaticMarkup(createElement(HomePage));
  expect(markup).toContain('id="about-mindscape"');
  expect(markup).toContain('href="/privacy"');
  expect(markup).toContain('href="/feedback"');
  expect(markup).toContain('Google sign-in is optional.');
  expect(await nextConfig.redirects?.()).toContainEqual({
    source: '/about', destination: '/#about-mindscape', permanent: true,
  });
});

it('keeps both use-case pages and links learning guidance to the live feature tour', () => {
  const learn = renderToStaticMarkup(createElement(VisualLearning));
  const generator = renderToStaticMarkup(createElement(MindMapGenerator));
  expect(learn).toContain('href="/use-cases/ai-mind-map-generator#map-generator-steps"');
  expect(generator).toContain('id="map-generator-steps"');
  expect(generator).toContain('href="/canvas?tour=mindscape"');
  expect(generator).not.toContain('The story behind MindScape');
});
