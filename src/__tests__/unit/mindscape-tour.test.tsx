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
  expect(screen.getByText('Open a topic below to explore this sample map. No sign-in needed for the tour.')).toBeInTheDocument();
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

it('shows actual map counts and previews the quiz for the selected sub-topic', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  const stats = screen.getByLabelText('Map at a glance');
  expect(stats).toHaveTextContent('5');
  expect(stats).toHaveTextContent('Sub-topics');
  fireEvent.click(screen.getByRole('button', { name: 'Quiz for Create a map' }));
  expect(screen.getByRole('dialog', { name: 'Quiz: Create a map' })).toBeInTheDocument();
});

it('shows current sample asset counts and opens both destinations from the overview', () => {
  render(<TooltipProvider><MindScapeCanvasTour /></TooltipProvider>);
  const overview = screen.getByRole('region', { name: 'Map at a glance' });
  const branches = MINDSCAPE_TOUR_MAP.subTopics;
  const categories = branches.flatMap(branch => branch.categories);
  expect(within(overview).getByText('Sub-topics').parentElement).toHaveTextContent(String(branches.length));
  expect(within(overview).getByText('Categories').parentElement).toHaveTextContent(String(categories.length));
  expect(within(overview).getByText('Concepts').parentElement).toHaveTextContent(String(categories.flatMap(category => category.subCategories).length));
  fireEvent.click(within(overview).getByRole('button', { name: 'Open Nested Maps: 2 direct sub-maps' }));
  expect(screen.getByRole('dialog', { name: 'Nested Maps' })).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Nested Maps' })).getByRole('button', { name: 'Close' }));
  fireEvent.click(within(overview).getByRole('button', { name: 'Open Image Gallery: 1 images' }));
  expect(screen.getByRole('dialog', { name: 'Image Gallery' })).toBeInTheDocument();
});
