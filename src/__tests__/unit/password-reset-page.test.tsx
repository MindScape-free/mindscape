import { fireEvent, render, screen } from '@testing-library/react';
import ResetPasswordPage from '@/app/auth/reset-password/page';
import { useAuth } from '@/lib/auth-context';

jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));

const updateUser = jest.fn();
function renderRecovery(recoveryUserId: string | null) {
    jest.mocked(useAuth).mockReturnValue({
        recoveryUserId, user: { id: 'u' }, isUserLoading: false, supabase: { auth: { updateUser } },
    } as unknown as ReturnType<typeof useAuth>);
    return render(<ResetPasswordPage />);
}
beforeEach(() => updateUser.mockReset());

it('does not accept a normal sign-in session or mismatched recovery session', () => {
    renderRecovery('another-user');
    expect(screen.getByText(/missing, expired/)).toBeVisible();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(updateUser).not.toHaveBeenCalled();
});
it('rejects a mismatched confirmation and reports only a confirmed password update', async () => {
    updateUser.mockResolvedValue({ data: { user: { id: 'u' } }, error: null });
    renderRecovery('u');
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'sample-example-123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different-example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    expect(screen.getByRole('alert')).toHaveTextContent('same password');
    expect(updateUser).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'sample-example-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeVisible();
});
