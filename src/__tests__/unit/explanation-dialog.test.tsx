import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ExplanationDialog } from '@/components/mind-map/explanation-dialog';
import type { ComponentProps } from 'react';

jest.mock('react-markdown', () => ({ __esModule: true, default: ({ children }: { children: string }) => <p>{children}</p> }));
jest.mock('remark-gfm', () => ({}));
jest.mock('remark-math', () => ({}));
jest.mock('rehype-katex', () => ({}));

type Props = ComponentProps<typeof ExplanationDialog>;
const defaultProps: Props = {
  isOpen: true, onClose: jest.fn(), title: 'How stars form', content: ['An explanation of the cloud.'],
  isLoading: false, explanationMode: 'Intermediate', onExplanationModeChange: jest.fn(),
  enrichment: null, isEnrichmentLoading: false, onExplainInChat: jest.fn(),
  quizAnswer: null, onQuizAnswer: jest.fn(), confidenceRating: null,
};
const renderPanel = (props: Partial<Props> = {}) => render(<ExplanationDialog {...defaultProps} {...props} />);
const studyTools: Props['enrichment'] = {
  learningPath: { before: 'Gravity', after: 'Fusion' },
  snapshot: { difficulty: 'Intermediate', readTimeMinutes: 3, similarTo: 'Clouds' },
  relatedNodes: [{ name: 'Protostar', icon: 'star', description: 'A young star.' }],
  realWorldRadar: [{ domain: 'Astronomy', icon: 'star', color: 'sky', application: 'Infrared observations.' }],
  timeline: [{ year: '2022', event: 'New observations.', isKey: true }],
  misconceptions: [{ claim: 'Stars form instantly.', correction: 'It takes time.' }],
  microQuiz: { question: 'What contracts?', options: [{ id: 'A', text: 'A cloud' }, { id: 'B', text: 'A planet' }], correctId: 'A', explanation: 'Gravity pulls the cloud together.' },
};

it('keeps close separate, focuses the title and lets the learner change levels during loading', async () => {
  const onClose = jest.fn(), onExplanationModeChange = jest.fn();
  renderPanel({ onClose, onExplanationModeChange, isLoading: true });
  expect(screen.getByRole('heading', { name: 'How stars form' })).toHaveFocus();
  const picker = screen.getByRole('combobox', { name: 'Explanation level' });
  const close = screen.getByRole('button', { name: 'Close explanation' });
  expect(picker.parentElement).not.toContainElement(close);
  expect(screen.queryByText('An explanation of the cloud.')).not.toBeInTheDocument();
  expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Beginner', 'Intermediate', 'Expert']);
  expect(picker).toHaveValue('Intermediate');
  fireEvent.change(picker, { target: { value: 'Beginner' } });
  expect(onExplanationModeChange).toHaveBeenCalledWith('Beginner');
  fireEvent.click(close);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('shows an inline retry instead of silently leaving a blank panel', () => {
  const onRetryExplanation = jest.fn(), onRetryEnrichment = jest.fn();
  renderPanel({ content: [], explanationError: true, onRetryExplanation, enrichmentError: true, onRetryEnrichment });
  expect(screen.getByText('Couldn’t load this explanation.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry explanation' }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry study tools' }));
  expect(onRetryExplanation).toHaveBeenCalledTimes(1);
  expect(onRetryEnrichment).toHaveBeenCalledTimes(1);
});

it('opens study sections independently and connects confidence, related maps, and chat actions', () => {
  const onExplainInChat = jest.fn(), onGenerateSubMap = jest.fn(), onConfidenceChange = jest.fn();
  renderPanel({ enrichment: studyTools, onExplainInChat, onGenerateSubMap, onConfidenceChange, confidenceRating: 3 });
  const open = (name: string) => { const button = screen.getByRole('button', { name }); expect(button).toHaveAttribute('aria-expanded', 'false'); fireEvent.click(button); expect(button).toHaveAttribute('aria-expanded', 'true'); };
  for (const item of ['Learning Path', 'Related concepts', 'Real-world examples', 'Timeline', 'Common misconceptions', 'Confidence']) open(item);
  expect(screen.getByText('Infrared observations.')).toBeInTheDocument();
  expect(screen.getByText('New observations.')).toBeInTheDocument();
  expect(screen.getByText('It takes time.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /previous.*Gravity/i }));
  expect(onExplainInChat).toHaveBeenCalledWith(expect.stringContaining('Gravity'));
  fireEvent.click(screen.getByRole('button', { name: 'Explain in chat: Protostar' }));
  expect(onExplainInChat).toHaveBeenCalledWith(expect.stringContaining('Protostar'));
  fireEvent.click(screen.getByRole('button', { name: 'Generate sub-map for Protostar' }));
  expect(onGenerateSubMap).toHaveBeenCalledWith('Protostar');
  expect(screen.getByRole('button', { name: 'Generate sub-map for Protostar' }).textContent).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Ask for a worked example in Astronomy' }));
  expect(onExplainInChat).toHaveBeenCalledWith(expect.stringContaining('Infrared observations.'));
  expect(screen.getByRole('button', { name: /confident/i })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: /can teach it/i }));
  expect(onConfidenceChange).toHaveBeenCalledWith(4);
});

it('keeps a quiz choice until checked, reveals feedback, and preserves it if the next question fails', async () => {
  const onQuizAnswer = jest.fn(), onRegenerateQuiz = jest.fn().mockRejectedValue(new Error('Unavailable'));
  renderPanel({ enrichment: studyTools, onQuizAnswer, onRegenerateQuiz });
  fireEvent.click(screen.getByRole('button', { name: 'Quiz' }));
  const check = screen.getByRole('button', { name: 'Check Answer' });
  expect(check).toBeDisabled();
  const option = screen.getByRole('button', { name: /A cloud/ });
  fireEvent.click(option);
  expect(option).toHaveAttribute('aria-pressed', 'true');
  expect(check).toBeEnabled();
  fireEvent.click(check);
  expect(onQuizAnswer).toHaveBeenCalledWith('A');
  expect(screen.getByText('Correct')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
  await waitFor(() => expect(screen.getByText('Your answer is still here.', { exact: false })).toBeInTheDocument());
  expect(screen.getByText('Correct')).toBeInTheDocument();
});

it('shows only myths with a readable correction and accepts explicit legacy fields', () => {
  const enrichment = { ...studyTools!, misconceptions: [
    { claim: 'Omitted correction', correction: '  ' },
    { myth: 'Stars form instantly.', reality: 'Star formation takes time.' },
  ] } as unknown as NonNullable<Props['enrichment']>;
  renderPanel({ enrichment });
  fireEvent.click(screen.getByRole('button', { name: 'Common misconceptions' }));
  expect(screen.queryByText('Omitted correction')).not.toBeInTheDocument();
  expect(screen.getByText('Star formation takes time.')).toBeInTheDocument();
  expect(screen.getAllByText('Correction')).toHaveLength(1);
});

it('uses icon-only actions and copies the exact explanation text', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    renderPanel();
    expect(screen.getByRole('button', { name: 'Explain in Chat' }).textContent).toBe('');
    const copy = screen.getByRole('button', { name: 'Copy explanation' });
    expect(copy.textContent).toBe('');
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('An explanation of the cloud.'));
  } finally {
    if (previous) Object.defineProperty(navigator, 'clipboard', previous);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
