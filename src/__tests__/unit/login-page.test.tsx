import { act, fireEvent, render, screen } from '@testing-library/react';
import LoginPage from '@/app/login/page';

const mockPush = jest.fn();
let mockQuery = '';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams(mockQuery),
}));
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ user: null, isUserLoading: false }),
}));
jest.mock('@/components/auth-form', () => ({
  AuthForm: ({ onSuccess, saveGuestMaps, presentation }: {
    onSuccess: () => void;
    saveGuestMaps: boolean;
    presentation: string;
  }) => <button onClick={onSuccess}>{presentation}: {saveGuestMaps ? 'save guest maps' : 'sign in'}</button>,
}));

describe('MindScape sign-in page', () => {
  beforeEach(() => {
    mockQuery = '';
    mockPush.mockClear();
  });

  it('shows an interactive Canvas sample and links to the guest tour', () => {
    render(<LoginPage />);
    expect(screen.queryByText('Your workspace')).not.toBeInTheDocument();
    expect(screen.getByText('interactive mind maps.')).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Preview topic' })).toHaveValue('stars');
    expect(screen.getByRole('button', { name: 'Gas and dust' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Protostar' }));
    expect(screen.getByRole('button', { name: 'Gas and dust' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Protostar' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/its growing center heats up/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nuclear fusion' }));
    expect(screen.getByText(/hydrogen starts fusing into helium/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Next|Replay|Pause)/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Sample topic')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Try the Canvas tour' })).toHaveAttribute('href', '/canvas?tour=mindscape');
  });

  it('advances every five seconds once and preserves manual selection', () => {
    jest.useFakeTimers();
    const original = window.matchMedia;
    window.matchMedia = jest.fn().mockReturnValue({
      matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn(),
    });
    try {
      render(<LoginPage />);
      const selected = (name: string) => expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      act(() => jest.advanceTimersByTime(4999));
      selected('Gas and dust');
      act(() => jest.advanceTimersByTime(1));
      selected('Protostar');
      const middle = screen.getByRole('button', { name: 'Protostar' });
      fireEvent.focus(middle);
      act(() => jest.advanceTimersByTime(10000));
      selected('Protostar');
      fireEvent.blur(middle, { relatedTarget: document.body });
      act(() => jest.advanceTimersByTime(4999));
      selected('Protostar');
      act(() => jest.advanceTimersByTime(1));
      selected('Nuclear fusion');
      act(() => jest.advanceTimersByTime(20000));
      selected('Nuclear fusion');
      fireEvent.click(screen.getByRole('button', { name: 'Gas and dust' }));
      act(() => jest.advanceTimersByTime(10000));
      selected('Gas and dust');
    } finally {
      window.matchMedia = original;
      jest.useRealTimers();
    }
  });

  it('offers three topics without changing the login route', () => {
    render(<LoginPage />);
    const topic = screen.getByRole('combobox', { name: 'Preview topic' });
    fireEvent.change(topic, { target: { value: 'water' } });
    expect(screen.getByRole('button', { name: 'Evaporation' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Precipitation' }));
    expect(screen.getByText(/fall back to Earth as rain or snow/)).toBeInTheDocument();
    fireEvent.change(topic, { target: { value: 'seed' } });
    expect(topic).toHaveDisplayValue('Seed growth');
    expect(screen.getByRole('button', { name: 'Soak' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Shoot' }));
    expect(screen.getByText(/grows up toward the light/)).toBeInTheDocument();
    fireEvent.change(topic, { target: { value: 'water' } });
    expect(screen.getByRole('button', { name: 'Precipitation' })).toHaveAttribute('aria-pressed', 'true');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('keeps the guest-map flag and the requested destination', () => {
    mockQuery = 'saveGuestMaps=1&redirect=%2Flibrary';
    render(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: 'page: save guest maps' }));
    expect(mockPush).toHaveBeenCalledWith('/library');
  });
});
