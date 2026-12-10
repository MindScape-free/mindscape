jest.mock('react-markdown', () => ({ __esModule: true, default: ({ children }: { children: string }) => <p>{children}</p> }));
jest.mock('remark-gfm', () => ({}));
jest.mock('remark-math', () => ({}));
jest.mock('rehype-katex', () => ({}));
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MindScapeCanvasTour } from '@/components/home/mindscape-canvas-tour';
import { MINDSCAPE_TOUR_MAP, MINDSCAPE_TOUR_URL, TOUR_REVIEWED_FOR_VERSION } from '@/lib/mindscape-tour';
import pkg from '../../../package.json';

it('does not expose the retired review action on the tour toolbar', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  expect(screen.queryByRole('button', { name: /start practicing|review due|all caught up/i })).not.toBeInTheDocument();
});

it('requires a tour review for the current application version', () => {
  expect(TOUR_REVIEWED_FOR_VERSION).toBe(pkg.version);
});

it('uses a real Canvas URL and has a dedicated branch for each part of the product', () => {
  expect(MINDSCAPE_TOUR_URL).toBe('/canvas?tour=mindscape');
  expect(MINDSCAPE_TOUR_MAP.topic).toBe('MindScape');
  expect(MINDSCAPE_TOUR_MAP.subTopics?.map(branch => branch.id)).toEqual(['create', 'explore', 'study', 'keep', 'settings']);
  const ids = new Set<string>();
  MINDSCAPE_TOUR_MAP.subTopics?.forEach(branch => {
    [branch, ...branch.categories, ...branch.categories.flatMap(group => group.subCategories)].forEach(item => {
      expect(item.id).toBeTruthy();
      expect(ids.has(item.id!)).toBe(false);
      ids.add(item.id!);
    });
  });
});

it('lets a visitor open the tour and complete the prewritten quiz', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  expect(screen.getByRole('heading', { name: 'MindScape', level: 1 })).toBeInTheDocument();
  expect(screen.getByText('Explore a sample map and try its tools. No sign-in needed.')).toBeInTheDocument();
  expect(screen.getByRole('toolbar', { name: 'Mind map toolbar' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Try a quiz$/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Study and practice', { exact: true }));
  fireEvent.click(screen.getByText('Practice tools', { exact: true }));
  fireEvent.click(screen.getByText('Quizzes and node Q&A', { exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Start quick check' }));
  expect(screen.getByRole('dialog', { name: 'MindScape quick check' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Create Map' }));
  expect(screen.getByText(/^Not quite\./)).toHaveTextContent('Not quite.');
  fireEvent.click(screen.getByRole('button', { name: 'Combine Sources' }));
  expect(screen.getByText(/^Correct\./)).toHaveTextContent('Correct.');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('link', { name: 'Create your own map' })).toHaveAttribute('href', '/');
});

it('lets visitors use the real Canvas toolbar on the sample page', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  const toolbar = screen.getByRole('toolbar', { name: 'Mind map toolbar' });
  expect(toolbar.parentElement).not.toHaveClass('fixed');
  expect(screen.queryByRole('combobox', { name: 'Map language' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guide me through Canvas' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
  expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));
  expect(screen.getByRole('region', { name: 'MindScape Branch View' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Branch View' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Explore View' }));

  fireEvent.click(screen.getByRole('button', { name: 'Map Summary' }));
  expect(screen.getByRole('dialog', { name: 'Sample summary' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Map' }));
  expect(screen.getByText(/This sample is not added to your Library/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));

  fireEvent.click(screen.getByRole('button', { name: /^Image Gallery/ }));
  expect(screen.getByRole('dialog', { name: 'Image Gallery' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'From idea to map' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));

  fireEvent.click(screen.getByRole('button', { name: 'Publish to Community' }));
  expect(screen.getByText(/This tour does not publish it/)).toBeInTheDocument();
});

it('groups sub-topic and category actions separately from concept actions', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
  const mobileActions = screen.getByRole('button', { name: 'Actions for Create a map' });
  expect(mobileActions).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(mobileActions);
  expect(mobileActions).toHaveAttribute('aria-expanded', 'true');
  const insight = screen.getByRole('button', { name: 'Toggle insights for Create a map' });
  expect(insight).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('heading', { name: 'Strategic Insight' })).toBeVisible();
  fireEvent.click(insight);
  expect(insight).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByRole('heading', { name: 'Strategic Insight' })).not.toBeInTheDocument();
  fireEvent.click(insight);
  expect(insight).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(mobileActions);
  expect(mobileActions).toHaveAttribute('aria-expanded', 'false');
  expect(insight).toHaveAttribute('aria-pressed', 'false');
  for (const name of ['Sub-topic actions', 'Category actions']) {
    const row = screen.getAllByRole('group', { name })[0];
    expect(within(row).getByRole('button', { name: /^Ask in Chat/ })).toBeEnabled();
    expect(within(row).getByRole('button', { name: /^Q&A/ })).toBeEnabled();
    expect(within(row).getByRole('button', { name: /quiz/i })).toBeEnabled();
    expect(within(row).queryByRole('button', { name: 'View details' })).not.toBeInTheDocument();
  }
});

it('previews a branch chat prompt without opening a live AI chat', async () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Ask in Chat about Create a map' }), { key: 'Enter' });
  const choices = await screen.findAllByRole('menuitem');
  expect(choices.map(item => item.getAttribute('aria-label'))).toEqual(['Summarize', 'Explain', 'Deep Dive']);
  fireEvent.click(choices[0]);
  expect(screen.getByRole('dialog', { name: 'Canvas chat' })).toBeInTheDocument();
  expect(screen.getByText(/This tour shows the prompt without sending it to AI/)).toBeInTheDocument();
  expect(screen.getByText('Summarize "Create a map" in the context of the map "MindScape" in 3–5 short bullets. Recap the existing material without introducing new topics.')).toBeInTheDocument();
});

it('offers an explanation level from the concept action row and previews practice separately from Quiz', async () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  const concept = screen.getByRole('heading', { name: 'Create Map' }).closest('[role="button"]') as HTMLElement;
  const actions = within(concept).getByRole('group', { name: 'Concept actions' });
  expect(within(actions).getAllByRole('button')).toHaveLength(7);
  fireEvent.keyDown(within(actions).getByRole('button', { name: 'View details' }), { key: 'Enter' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const levels = await screen.findAllByRole('menuitem');
  expect(levels.map(item => item.getAttribute('aria-label'))).toEqual(['Beginner', 'Intermediate', 'Expert']);
  fireEvent.click(levels[0]);
  expect(screen.getByRole('dialog', { name: 'Create Map' })).toBeInTheDocument();
  expect(screen.getByText(/Beginner explanation preview/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close explanation' }));
  fireEvent.click(within(actions).getByRole('button', { name: 'Q&A for Create Map' }));
  const qa = within(screen.getByRole('dialog', { name: 'Q&A: Create Map' }));
  expect(qa.getByRole('radio', { name: /Standard/ })).toBeChecked();
  fireEvent.click(qa.getByRole('radio', { name: /Detailed/ }));
  expect(qa.getByRole('radio', { name: /Detailed/ })).toBeChecked();
  fireEvent.click(qa.getByRole('button', { name: /Can you explain Create Map/ }));
  const preview = screen.getByRole('dialog', { name: 'Canvas chat' });
  expect(preview).toHaveTextContent('Can you explain Create Map and give one example?');
  expect(preview).not.toHaveTextContent('Give a detailed answer');
  expect(preview).not.toHaveTextContent('Parent topics are context only');
  expect(screen.queryByRole('dialog', { name: 'MindScape quick check' })).not.toBeInTheDocument();
});

it('offers local details and image previews in Branch View without locking the tour page', async () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));
  const branch = screen.getByRole('region', { name: 'MindScape Branch View' });
  expect(branch.closest('[data-canvas-branch-viewport]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
  fireEvent.click(within(branch).getByRole('button', { name: 'Create Map' }));
  const panel = within(branch).getByRole('complementary', { name: 'Selected card details' });
  fireEvent.keyDown(within(panel).getByRole('button', { name: 'View details' }), { key: 'Enter' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Expert' }));
  expect(screen.getByText(/Expert explanation preview/)).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Create Map' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close explanation' }));
  fireEvent.click(within(panel).getByRole('button', { name: 'Generate image' }));
  expect(screen.getByRole('dialog', { name: 'Generate image: Create Map' })).toBeInTheDocument();
  expect(screen.getByText(/No image is generated in this tour/)).toBeInTheDocument();
});

it('demonstrates the real Nested Maps dialog with its main map and example sub-maps', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Mind map toolbar' })).getByRole('button', { name: /Nested Maps/ }));
  expect(screen.getByRole('dialog', { name: 'Nested Maps' })).toBeInTheDocument();
  expect(screen.getByText('3 sub-maps')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Choosing a source Level 1/ }));
  fireEvent.click(screen.getByRole('button', { name: /Working with notes Level 2/ }));
  expect(screen.getByRole('region', { name: 'Actions for Working with notes' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete sub-map' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open map' }));
  expect(screen.getByRole('dialog', { name: 'Working with notes' })).toBeInTheDocument();
  expect(screen.getByText(/without loading or generating a map/)).toBeInTheDocument();
});

it('keeps a concise tour intro without repeating toolbar actions or stats', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  const intro = screen.getByRole('banner');
  expect(within(intro).getByText('Canvas tour')).toBeInTheDocument();
  expect(within(intro).queryByRole('button')).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Map at a glance' })).not.toBeInTheDocument();
  expect(within(intro).queryByRole('heading', { name: 'Try the Canvas toolbar' })).not.toBeInTheDocument();
  const guide = screen.getByRole('region', { name: 'Try the Canvas toolbar' });
  expect(guide).toHaveAccessibleDescription(/Start in Explore View.*Branch View.*Quiz.*Map Summary.*Nothing is saved to your account/);
  expect(within(guide).getByRole('toolbar', { name: 'Mind map toolbar' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Quiz for Create a map' }));
  expect(screen.getByRole('dialog', { name: 'Quiz: Create a map' })).toBeInTheDocument();
});

it('shows both concept sentences in Explore View and Branch View details', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  const description = /Enter a topic, paste a supported link.*As a guest, you can try a limited number/;
  expect(screen.getByText(description)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));
  fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
  const branch = screen.getByRole('region', { name: 'MindScape Branch View' });
  fireEvent.click(within(branch).getByRole('button', { name: 'Create Map' }));
  const details = within(branch).getByRole('complementary', { name: 'Selected card details' });
  expect(within(details).getByText(description)).toBeVisible();
});

it('refits Branch View after individual and bulk expansion changes, without disabling manual zoom', () => {
  const viewportWidth = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
  const viewportHeight = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
  try {
    render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));
    const graph = screen.getByRole('region', { name: 'Connected branches' });
    const scale = () => Number((graph.firstElementChild as HTMLElement).style.transform.match(/scale\(([^)]+)\)/)?.[1]);
    fireEvent.click(within(graph).getByRole('button', { name: 'Expand Create a map' }));
    const expanded = scale();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }));
    expect(scale()).toBeGreaterThan(expanded);
    fireEvent.click(within(graph).getByRole('button', { name: 'Collapse Create a map' }));
    const collapsed = scale();
    expect(collapsed).toBeGreaterThan(expanded);
    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(scale()).toBeLessThan(expanded);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse All' }));
    expect(scale()).toBeCloseTo(collapsed);
  } finally {
    viewportWidth.mockRestore();
    viewportHeight.mockRestore();
  }
});
