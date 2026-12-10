import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SignupPage from '@/app/signup/page';
import { AuthForm } from '@/components/auth-form';

const mockSignup = jest.fn();
const mockPush = jest.fn();
const mockToast = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams('email=test%40example.com'),
}));
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ signUp: mockSignup }),
}));
jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));
jest.mock('@/lib/tracker', () => ({ logAdminActivity: jest.fn() }));

describe('compact signup', () => {
  beforeEach(() => jest.clearAllMocks());

  it('preserves prefilled email and submits from the standalone page', async () => {
    mockSignup.mockResolvedValue({ needsEmailConfirmation: true });
    render(<SignupPage />);
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Sam' } });
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'test-password' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'test-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(mockSignup).toHaveBeenCalledWith('test@example.com', 'test-password', 'Sam');
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/login'));
  });

  it('groups the four email signup fields and preserves password validation', async () => {
    render(<AuthForm presentation="page" headingAs="h1" />);
    const fieldOrder = () => [...document.querySelectorAll('.pageFields input')].map(input => input.id);
    expect(fieldOrder()).toEqual(['auth-email', 'auth-password']);
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(fieldOrder()).toEqual(['auth-name', 'auth-email', 'auth-password', 'auth-confirm-password']);
    const confirmation = screen.getByLabelText('Confirm Password');
    const fields = confirmation.parentElement?.parentElement?.parentElement;
    expect(fields).toHaveClass('pageFields');
    expect(fields?.closest('[data-page-signup]')).toBeInTheDocument();
    expect(within(fields!).getByLabelText('Name')).toBeVisible();
    expect(within(fields!).getByLabelText('Email')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } });
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'test-password' } });
    fireEvent.change(confirmation, { target: { value: 'different-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    // The motion wrapper starts at opacity 0 in jsdom.
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(mockSignup).not.toHaveBeenCalled();
  });
});
