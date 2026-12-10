import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FirstMapFeedback } from '@/components/feedback/FirstMapFeedback';
import { claimCanvasFeedback, optOutCanvasFeedback, submitCanvasFeedback } from '@/app/actions/first-map-feedback';

jest.mock('@/app/actions/first-map-feedback', () => ({
  claimCanvasFeedback: jest.fn(), optOutCanvasFeedback: jest.fn(), submitCanvasFeedback: jest.fn(),
}));

const claim = jest.mocked(claimCanvasFeedback);
const submit = jest.mocked(submitCanvasFeedback);
const optOut = jest.mocked(optOutCanvasFeedback);

beforeEach(() => {
  jest.resetAllMocks();
  claim.mockResolvedValue({ token: 'daily-token', firstMap: true });
  submit.mockResolvedValue({ ok: true });
  optOut.mockResolvedValue({ ok: true });
});

test('does not claim before the learner interacts', () => {
  render(<FirstMapFeedback mapId="map" context={null} />);
  expect(claim).not.toHaveBeenCalled();
});

test('does not show a prompt after a daily claim is denied', async () => {
  claim.mockResolvedValue(null);
  render(<FirstMapFeedback mapId="map" context="explore" />);
  await waitFor(() => expect(claim).toHaveBeenCalledWith('map'));
  expect(screen.queryByRole('button', { name: 'Quick feedback' })).toBeNull();
});

test('claims only once across StrictMode and sends the visible question context', async () => {
  const { rerender } = render(<StrictMode><FirstMapFeedback mapId="map" context="explore" /></StrictMode>);
  const trigger = await screen.findByRole('button', { name: 'Quick feedback' });
  rerender(<StrictMode><FirstMapFeedback mapId="map" context="branch" /></StrictMode>);
  fireEvent.click(trigger);
  expect(screen.getByText('Did Branch View make it easier to see how ideas connect?')).toBeVisible();
  rerender(<StrictMode><FirstMapFeedback mapId="map" context="explore" /></StrictMode>);
  fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
  expect(await screen.findByText('Thanks for your feedback.')).toBeInTheDocument();
  expect(submit).toHaveBeenCalledWith('daily-token', 'branch', 'easy');
  expect(claim).toHaveBeenCalledTimes(1);
});

test('waits for the quiz to close and lets people skip today without saving an answer', async () => {
  const { rerender } = render(<FirstMapFeedback mapId="map" context="quiz" paused />);
  expect(claim).not.toHaveBeenCalled();
  rerender(<FirstMapFeedback mapId="map" context="quiz" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Quick feedback' }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip today' }));
  expect(screen.queryByRole('button', { name: 'Quick feedback' })).toBeNull();
  expect(submit).not.toHaveBeenCalled();
  expect(optOut).not.toHaveBeenCalled();
});

test('returning learners get current-map wording and can turn off future prompts', async () => {
  claim.mockResolvedValue({ token: 'daily-token', firstMap: false });
  render(<FirstMapFeedback mapId="existing" context="explore" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Quick feedback' }));
  expect(screen.getByText('How easy was it to find your way around this map?')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: "Don't show again" }));
  expect(await screen.findByText('Quick feedback is turned off for your account.')).toBeInTheDocument();
  expect(optOut).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});

test('does not report a failed opt-out as saved', async () => {
  optOut.mockResolvedValue({ ok: false });
  render(<FirstMapFeedback mapId="map" context="explore" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Quick feedback' }));
  fireEvent.click(screen.getByRole('button', { name: "Don't show again" }));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByRole('button', { name: "Don't show again" })).toBeEnabled();
});
