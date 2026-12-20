import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { MindMapAccordion } from '@/components/mind-map/mind-map-accordion';
import { TooltipProvider } from '@/components/ui/tooltip';
import { createMockMindMapData } from '../helpers/test-data';

const map = createMockMindMapData();
const noop = () => {};

function Fixture({ onChat, onQuiz = noop, onGenerate = noop }: { onChat: (prompt: string) => void; onQuiz?: (topic: string) => void; onGenerate?: () => void }) {
  const [openSubTopics, setOpenSubTopics] = useState<string[]>([]);
  const [openCategories, setOpenCategories] = useState<string[]>([]);
  return <TooltipProvider>
    <MindMapAccordion mindMap={map} onExplainInChat={onChat}
      onGenerateNewMap={onGenerate} onStartQuiz={onQuiz} onPracticeClick={noop}
      onGenerateImage={noop} onSubCategoryClick={noop} generatingNode={null} nestedExpansions={[]}
      openSubTopics={openSubTopics} setOpenSubTopics={setOpenSubTopics}
      openCategories={openCategories} setOpenCategories={setOpenCategories} />
  </TooltipProvider>;
}

it.each([
  ['Explain', /^Explain .* in plain language\. Define/],
  ['Summarize', /^Summarize .* in 3–5 short bullets\./],
  ['Deep Dive', /^Give me a detailed deep dive into .*\. Explain how and why/],
])('sends the %s prompt only after choosing it and does not expand the subtopic', async (action, expected) => {
  const onChat = jest.fn();
  render(<Fixture onChat={onChat} />);
  const heading = screen.getByRole('heading', { name: 'Machine Learning' });
  const row = heading.closest('[role="button"]')!;
  const trigger = within(row as HTMLElement).getByRole('button', { name: 'Ask in Chat about Machine Learning' });
  expect(screen.queryByRole('button', { name: /Deep dive into Machine Learning|Summarize Machine Learning in chat/ })).not.toBeInTheDocument();
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'Enter' });
  const menu = await screen.findByRole('menu');
  expect(row).toHaveAttribute('aria-expanded', 'false');
  expect(onChat).not.toHaveBeenCalled();
  const options = within(menu).getAllByRole('menuitem');
  expect(options.map(option => option.getAttribute('aria-label'))).toEqual(['Summarize', 'Explain', 'Deep Dive']);
  expect(within(menu).getByRole('menuitem', { name: 'Summarize' })).toHaveAccessibleDescription('3–5 key points.');
  const choice = within(menu).getByRole('menuitem', { name: action });
  if (action === 'Deep Dive') {
    act(() => choice.focus());
    fireEvent.keyDown(choice, { key: 'Enter' });
  } else {
    fireEvent.click(choice);
  }
  expect(row).toHaveAttribute('aria-expanded', 'false');
  expect(onChat).toHaveBeenCalledTimes(1);
  expect(onChat.mock.calls[0][0]).toMatch(expected);
  expect(onChat.mock.calls[0][0]).toContain('"Machine Learning" in the context of the map "Introduction to Machine Learning"');
});

it('returns focus without sending a prompt when Escape dismisses the menu', async () => {
  const onChat = jest.fn();
  render(<Fixture onChat={onChat} />);
  const trigger = screen.getByRole('button', { name: 'Ask in Chat about Deep Learning' });
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'Enter' });
  const menu = await screen.findByRole('menu');
  fireEvent.keyDown(within(menu).getByRole('menuitem', { name: 'Explain' }), { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(onChat).not.toHaveBeenCalled();
});

it('keeps the trigger tooltip short and sends the correct category and concept context', async () => {
  const onChat = jest.fn();
  render(<Fixture onChat={onChat} />);
  act(() => screen.getByRole('button', { name: 'Ask in Chat about Machine Learning' }).focus());
  const tooltip = await screen.findByRole('tooltip');
  expect(tooltip).toHaveTextContent(/^Ask in Chat$/);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Ask in Chat about Machine Learning' }), { key: 'Enter' });
  const menu = await screen.findByRole('menu');
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  const explain = within(menu).getByRole('menuitem', { name: 'Explain' });
  const deepDive = within(menu).getByRole('menuitem', { name: 'Deep Dive' });
  act(() => explain.focus());
  expect(explain).toHaveAttribute('data-highlighted');
  expect(deepDive).not.toHaveAttribute('data-highlighted');
  act(() => deepDive.focus());
  expect(deepDive).toHaveAttribute('data-highlighted');
  expect(explain).not.toHaveAttribute('data-highlighted');
  expect(deepDive).toHaveAccessibleDescription('Examples and connections.');
  fireEvent.keyDown(deepDive, { key: 'Escape' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Ask in Chat about Machine Learning' })).toHaveFocus());
  fireEvent.click(screen.getByRole('heading', { name: 'Machine Learning' }));
  const category = screen.getByRole('heading', { name: 'Supervised Learning' });
  fireEvent.keyDown(screen.getByRole('button', { name: 'Ask in Chat about Supervised Learning' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Summarize' }));
  expect(onChat).toHaveBeenLastCalledWith(expect.stringContaining('"Supervised Learning" in the context of the map "Introduction to Machine Learning" under "Machine Learning"'));
  expect(category.closest('[role="button"]')).toHaveAttribute('aria-expanded', 'false');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Ask in Chat about Supervised Learning' })).toHaveFocus());
  fireEvent.click(category);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Ask in Chat about Linear Regression' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Deep Dive' }));
  expect(onChat).toHaveBeenLastCalledWith(expect.stringContaining('under "Machine Learning" → "Supervised Learning"'));
  expect(onChat).toHaveBeenCalledTimes(2);
});

it('uses a single spacing group for the visible actions on sub-topics and categories', () => {
  render(<Fixture onChat={noop} />);
  const branch = screen.getByRole('heading', { name: 'Machine Learning' });
  const branchActions = within(branch.closest('[role="button"]') as HTMLElement).getByRole('group', { name: 'Sub-topic actions' });
  fireEvent.click(branch);
  const category = screen.getByRole('heading', { name: 'Supervised Learning' });
  const categoryActions = within(category.closest('[role="button"]') as HTMLElement).getByRole('group', { name: 'Category actions' });
  for (const group of [branchActions, categoryActions]) {
    const card = group.closest('.clay-card');
    expect(card).toBeInTheDocument();
    expect(card?.querySelector('.clay-icon-bubble')).toBeInTheDocument();
    const buttons = within(group).getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    expect(buttons.every(button => button.parentElement === group)).toBe(true);
    expect(group).toHaveClass('sm:gap-3');
  }
});

it('keeps category actions from also toggling the category', () => {
  const onQuiz = jest.fn();
  const onGenerate = jest.fn();
  render(<Fixture onChat={noop} onQuiz={onQuiz} onGenerate={onGenerate} />);
  fireEvent.click(screen.getByRole('heading', { name: 'Machine Learning' }));
  const category = screen.getByRole('heading', { name: 'Supervised Learning' }).closest('[role="button"]')!;
  const actions = within(category as HTMLElement);
  fireEvent.click(actions.getByRole('button', { name: 'Generate sub-map for Supervised Learning' }));
  fireEvent.click(actions.getByRole('button', { name: 'Start quiz for Supervised Learning' }));
  expect(onGenerate).toHaveBeenCalledTimes(1);
  expect(onQuiz).toHaveBeenCalledWith('Supervised Learning');
  expect(category).toHaveAttribute('aria-expanded', 'false');
});
