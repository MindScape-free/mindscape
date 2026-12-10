import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MindMapTreeView } from '@/components/mind-map/mind-map-tree-view';
import { getInitialTreeCollapsed } from '@/lib/mind-map-expansion';
import { createMockMindMapData } from '../helpers/test-data';
import type { MindMapData } from '@/types/mind-map';

const map = createMockMindMapData();
const panel = () => within(screen.getByRole('complementary', { name: 'Selected card details' }));
const graph = () => within(screen.getByRole('region', { name: 'Connected branches' }));

function CanvasFixture({ data = map }: { data?: MindMapData }) {
  const [collapsed, setCollapsed] = useState(() => getInitialTreeCollapsed(data));
  return <MindMapTreeView data={data} collapsedNodes={collapsed} onCollapsedNodesChange={setCollapsed} />;
}

it('shows Multi mode branches and expands categories to reveal connected concepts', () => {
  render(<CanvasFixture data={createMockMindMapData({ mode: 'multi' })} />);
  expect(screen.queryByText('This map has no branches yet.')).not.toBeInTheDocument();
  expect(graph().queryByRole('button', { name: 'Linear Regression' })).not.toBeInTheDocument();
  fireEvent.click(graph().getByRole('button', { name: 'Expand Machine Learning' }));
  fireEvent.click(graph().getByRole('button', { name: 'Expand Supervised Learning' }));
  fireEvent.click(graph().getByRole('button', { name: 'Linear Regression' }));
  expect(panel().getByRole('heading', { name: 'Linear Regression' })).toBeVisible();
});

it('keeps the connected cards visible while following a concept and its ancestors', () => {
  render(<CanvasFixture />);
  expect(screen.queryByRole('complementary', { name: 'Selected card details' })).not.toBeInTheDocument();
  const details = screen.getByRole('button', { name: 'Show details' });
  expect(details).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(details);
  expect(panel().getByRole('heading', { name: map.topic })).toBeInTheDocument();
  expect(graph().queryByRole('button', { name: 'Supervised Learning' })).not.toBeInTheDocument();
  fireEvent.click(graph().getByRole('button', { name: 'Expand Machine Learning' }));
  const control = graph().getByRole('button', { name: 'Expand Supervised Learning' });
  expect(control).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(control);
  fireEvent.click(graph().getByRole('button', { name: 'Linear Regression' }));
  expect(panel().getByRole('heading', { name: 'Linear Regression' })).toBeInTheDocument();
  expect(graph().getByRole('button', { name: 'Linear Regression' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const ancestors = within(panel().getByRole('navigation', { name: 'Path to selected card' }));
  fireEvent.click(ancestors.getByRole('button', { name: 'Supervised Learning' }));
  expect(panel().getByRole('heading', { name: 'Supervised Learning' })).toBeInTheDocument();
});

it('can jump to a top-level branch without expanding other branches', () => {
  render(<CanvasFixture />);
  const jump = screen.getByRole('combobox', { name: 'Jump to a branch' });
  const options = within(jump).getAllByRole('option');
  const target = options.at(-1) as HTMLOptionElement;
  fireEvent.change(jump, { target: { value: target.value } });
  expect(panel().getByRole('heading', { name: target.textContent!.replace(/^\d+\.\s/, '') })).toBeInTheDocument();
  expect(graph().queryByRole('button', { name: 'Linear Regression' })).not.toBeInTheDocument();
});

it('shows the main topic and an honest empty state when there are no branches', () => {
  render(<MindMapTreeView data={{ ...map, mode: 'single', subTopics: [] }} />);
  expect(screen.getByText('This map has no branches yet.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
  expect(panel().getByRole('heading', { name: map.topic })).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Jump to a branch' })).not.toBeInTheDocument();
});

it('keeps image generation available for the main topic without starting it automatically', () => {
  const onGenerateImage = jest.fn();
  render(<MindMapTreeView data={map} onGenerateImage={onGenerateImage} />);
  expect(onGenerateImage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
  fireEvent.click(panel().getByRole('button', { name: 'Generate image' }));
  expect(onGenerateImage).toHaveBeenCalledWith(map.topic, undefined);
});

it('dismisses details without changing the selected card and returns keyboard focus', () => {
  render(<CanvasFixture />);
  const node = graph().getByRole('button', { name: 'Machine Learning' });
  fireEvent.click(node, { detail: 0 });
  const close = panel().getByRole('button', { name: 'Close details' });
  expect(close).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute('aria-expanded', 'true');
  fireEvent.keyDown(close, { key: 'Escape' });
  expect(node).toHaveFocus();
  expect(node).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('complementary', { name: 'Selected card details' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
  expect(panel().getByRole('heading', { name: 'Machine Learning' })).toBeInTheDocument();
});

it('keeps the same family accent on a branch and its descendants', () => {
  render(<CanvasFixture />);
  const tone = (label: string) => graph().getByRole('button', { name: label }).parentElement!.style.getPropertyValue('--tone');
  const branchTone = tone('Machine Learning');
  expect(branchTone).toBeTruthy();
  expect(tone(map.topic)).not.toBe(branchTone);
  const jump = screen.getByRole('combobox', { name: 'Jump to a branch' });
  const second = within(jump).getAllByRole('option').at(-1)!.textContent!.replace(/^\d+\.\s/, '');
  expect(second).not.toBe('Machine Learning');
  expect(tone(second)).not.toBe(branchTone);
  fireEvent.click(graph().getByRole('button', { name: 'Expand Machine Learning' }));
  expect(tone('Supervised Learning')).toBe(branchTone);
  fireEvent.click(graph().getByRole('button', { name: 'Expand Supervised Learning' }));
  expect(tone('Linear Regression')).toBe(branchTone);
});

it('keeps actions icon-only, named, and bound to the selected card', () => {
  const onStartQuiz = jest.fn();
  const onGenerateImage = jest.fn();
  render(<MindMapTreeView data={map} onStartQuiz={onStartQuiz} onGenerateImage={onGenerateImage} />);
  fireEvent.click(graph().getByRole('button', { name: 'Machine Learning' }));
  const actions = within(panel().getByRole('group', { name: 'Card actions' }));
  const quiz = actions.getByRole('button', { name: 'Quiz' });
  expect(quiz.textContent).toBe('');
  expect(actions.getByRole('button', { name: 'Generate image' }).textContent).toBe('');
  expect(actions.getByRole('button', { name: 'Show connected cards' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(actions.getByRole('button', { name: 'Show connected cards' }));
  expect(actions.getByRole('button', { name: 'Hide connected cards' })).toHaveAttribute('aria-expanded', 'true');
  expect(onGenerateImage).not.toHaveBeenCalled();
  fireEvent.click(quiz);
  expect(onStartQuiz).toHaveBeenCalledWith('Machine Learning');
});

it.each([
  { width: 920, height: 580 },
  { width: 390, height: 230 },
])('fits all visible branches in the $width x $height viewport when details open', ({ width, height }) => {
  render(<CanvasFixture />);
  const viewport = screen.getByRole('region', { name: 'Connected branches' });
  const toggle = screen.getByRole('button', { name: 'Show details' });
  const opening = () => toggle.getAttribute('aria-expanded') === 'true';
  Object.defineProperties(viewport, {
    clientWidth: { get: () => opening() ? width : 1200 },
    clientHeight: { get: () => opening() ? height : 580 },
  });
  const mapLayer = viewport.firstElementChild as HTMLElement;
  const transform = () => mapLayer.style.transform;
  fireEvent.click(graph().getByRole('button', { name: 'Expand Machine Learning' }));
  fireEvent.click(graph().getByRole('button', { name: 'Expand Supervised Learning' }));
  fireEvent.click(screen.getByRole('button', { name: 'Fit map' }));
  const beforeOpening = transform();
  fireEvent.click(graph().getByRole('button', { name: 'Linear Regression' }));
  const autoFitted = transform();
  expect(autoFitted).not.toBe(beforeOpening);
  expect(panel().getByRole('heading', { name: 'Linear Regression' })).toBeInTheDocument();
  const [x, y, zoom] = autoFitted.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  const diagram = mapLayer.querySelector('svg')!;
  expect(x).toBeGreaterThanOrEqual(0);
  expect(y).toBeGreaterThanOrEqual(0);
  expect(x + Number(diagram.getAttribute('width')) * zoom).toBeLessThanOrEqual(width);
  expect(y + Number(diagram.getAttribute('height')) * zoom).toBeLessThanOrEqual(height);
  fireEvent.click(screen.getByRole('button', { name: 'Fit map' }));
  expect(transform()).toBe(autoFitted);

  fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }));
  const manual = transform();
  fireEvent.click(graph().getByRole('button', { name: 'Machine Learning' }));
  expect(manual).not.toBe(autoFitted);
  expect(transform().match(/scale\([^)]+\)/)?.[0]).toBe(manual.match(/scale\([^)]+\)/)?.[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Hide details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
  expect(transform()).toBe(autoFitted);
});

it.each([map.topic, 'Machine Learning', 'Supervised Learning', 'Linear Regression'])('offers Ask in Chat for %s in Branch View', async name => {
    const onChat = jest.fn();
    render(<MindMapTreeView data={map} onExplainInChat={onChat} />);
    fireEvent.click(graph().getByRole('button', { name: 'Expand Machine Learning' }));
    fireEvent.click(graph().getByRole('button', { name: 'Expand Supervised Learning' }));
    fireEvent.click(graph().getByRole('button', { name }));
    fireEvent.keyDown(panel().getByRole('button', { name: 'Ask in Chat about ' + name }), { key: 'Enter' });
    expect(onChat).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Summarize' }));
    expect(onChat).toHaveBeenCalledTimes(1);
    expect(onChat).toHaveBeenCalledWith(expect.stringContaining('Summarize "' + name + '"'));
    expect(screen.queryByRole('complementary', { name: 'Selected card details' })).not.toBeInTheDocument();
});
