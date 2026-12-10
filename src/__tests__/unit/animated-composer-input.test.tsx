import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { AnimatedComposerInput } from '@/components/mind-map/animated-composer-input';

const examples = ['Solar power', 'Geothermal power'] as const;

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('types the next example without filling the input, and stops when focused', () => {
  jest.useFakeTimers();
  const view = render(<AnimatedComposerInput aria-label="Topic" examples={examples} value="" readOnly />);
  const field = screen.getByLabelText('Topic');
  const box = within(field.parentElement!);

  expect(box.getByText('Solar power').parentElement).toHaveAttribute('aria-hidden', 'true');
  act(() => jest.advanceTimersByTime(4245));
  expect(box.getByText('Ge')).toBeInTheDocument();
  act(() => jest.advanceTimersByTime(1000));
  expect(box.getByText('Geothermal power')).toBeInTheDocument();
  expect(field).toHaveValue('');
  expect(field).toHaveAttribute('autocomplete', 'off');
  expect(field).not.toHaveAttribute('list');

  fireEvent.focus(field);
  expect(box.queryByText('Geothermal power')).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(5000));
  expect(box.queryByText('Geothermal power')).not.toBeInTheDocument();
  expect(field).toHaveAttribute('placeholder', 'Solar power');

  fireEvent.blur(field);
  expect(box.getByText('Solar power')).toBeInTheDocument();
  view.rerender(<AnimatedComposerInput aria-label="Topic" examples={examples} value="Real topic" readOnly />);
  expect(box.queryByText('Solar power')).not.toBeInTheDocument();
  expect(field).toHaveValue('Real topic');
});

it('keeps the native hint without animating when reduced motion is enabled', () => {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  jest.spyOn(window, 'matchMedia').mockReturnValue({ ...media, matches: true });
  jest.useFakeTimers();
  render(<AnimatedComposerInput aria-label="Topic" examples={examples} value="" readOnly />);
  const field = screen.getByLabelText('Topic');
  const box = within(field.parentElement!);

  act(() => jest.advanceTimersByTime(10000));
  expect(field).toHaveAttribute('placeholder', 'Solar power');
  expect(box.queryByText('Solar power')).not.toBeInTheDocument();
  expect(box.queryByText('Geothermal power')).not.toBeInTheDocument();
});

it('uses short examples on a phone without changing the field value', () => {
  const media = window.matchMedia('(max-width: 639px)');
  jest.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...media, matches: query === '(max-width: 639px)' }));
  const mobileExamples = ['Stars', 'Seasons'] as const;
  render(<AnimatedComposerInput aria-label="Topic" examples={examples} mobileExamples={mobileExamples} value="" readOnly />);
  expect(screen.getByLabelText('Topic')).toHaveAttribute('placeholder', 'Stars');
  expect(screen.getByLabelText('Topic')).toHaveValue('');
});
