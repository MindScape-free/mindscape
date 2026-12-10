import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ProfilePage from '@/app/profile/page';
import { useAuth } from '@/lib/auth-context';

const mockReplace = jest.fn();
const mockToast = jest.fn();
const mockReset = jest.fn();
const mockProfile = jest.fn();
let mockAnalyticsRows: { id: string; mode: string; depth: string }[] = [];
const mockSupabase = {
    from: (table: string) => {
        if (table === 'user_profiles') {
            return { select: () => ({ eq: () => ({ maybeSingle: mockProfile }) }) };
        }
        const q = {
            select: jest.fn(), eq: jest.fn(), or: jest.fn(), is: jest.fn(), order: jest.fn(), range: jest.fn(), limit: jest.fn(), gt: jest.fn(),
            abortSignal: jest.fn().mockResolvedValue({ data: [], count: 0, error: null }),
        };
        for (const method of ['eq', 'or', 'is', 'order', 'range', 'limit', 'gt'] as const) q[method].mockReturnValue(q);
        q.select.mockImplementation((columns: string) => {
            if (table === 'mindmaps' && columns.startsWith('id, is_sub_map,') && mockAnalyticsRows.length) {
                const data = mockAnalyticsRows;
                mockAnalyticsRows = [];
                q.abortSignal.mockResolvedValueOnce({ data, error: null });
            }
            return q;
        });
        return q;
    },
};
const mockRouter = { replace: mockReplace, push: jest.fn() };
const mockParams = new URLSearchParams('tab=security');
const mockNoop = jest.fn();
const mockLoadSettings = jest.fn();
let mockAIProvider = 'freellmapi';

jest.mock('next/navigation', () => ({ useRouter: () => mockRouter, useSearchParams: () => mockParams }));
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/supabase-db', () => ({ getSupabaseClient: () => mockSupabase, getUserImageSettings: () => mockLoadSettings() }));
jest.mock('@/app/actions', () => ({}));
jest.mock('@/app/actions/account-deletion', () => ({ deleteOwnAccountAction: jest.fn() }));
jest.mock('@/contexts/ai-config-context', () => ({
    useAIConfig: () => ({ config: { provider: mockAIProvider }, refreshBalance: mockNoop, updateConfig: mockNoop }),
}));
jest.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock('@/components/model-selector', () => ({ CompactModelSelector: () => null }));

const account = { id: 'u1', displayName: 'Explorer', email: 'account@example.test' };
const auth = (isUserLoading: boolean, user: typeof account | null) => {
    jest.mocked(useAuth).mockReturnValue({
        user, isUserLoading, signOut: mockNoop, resetPassword: mockReset,
    } as unknown as ReturnType<typeof useAuth>);
};

beforeEach(() => {
    jest.clearAllMocks();
    mockAnalyticsRows = [];
    mockAIProvider = 'freellmapi';
    mockProfile.mockReset().mockResolvedValue({ data: null, error: null });
    mockReset.mockReset();
    mockLoadSettings.mockReset().mockResolvedValue(null);
    mockParams.set('tab', 'security');
    auth(false, account);
});

it('keeps the loading state instead of showing sign in before auth resolves', () => {
    auth(true, null);
    render(<ProfilePage />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your profile');
    expect(screen.queryByText('Sign in to view your profile')).not.toBeInTheDocument();
});
it('offers retry for signed-in read failures rather than an empty Dashboard', async () => {
    mockProfile.mockResolvedValueOnce({ data: null, error: { code: 'denied' } });
    render(<ProfilePage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Your profile could not be loaded');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Send reset link' })).toBeVisible();
});
it('loads the Security deep link and does not claim email was sent on a returned auth error', async () => {
    mockReset.mockResolvedValue({ error: new Error('rate limited') });
    render(<ProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send reset link' }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not send reset email' })));
    expect(mockReset).toHaveBeenCalledWith(account.email);
    expect(mockToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Reset Email Sent' }));
});


it('restores the sidebar and opens the preferences deep link', async () => {
    mockParams.set('tab', 'preferences');
    render(<ProfilePage />);
    expect(await screen.findByRole('complementary', { name: 'Profile sections' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Preferences' }).some(button => button.getAttribute('aria-current') === 'page')).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Default language' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Edit display name' }));
    expect(screen.getByLabelText('Display name')).toHaveValue('Explorer');
});

it('keeps credential changes disabled when AI settings cannot be read', async () => {
    mockParams.set('tab', 'lab');
    mockLoadSettings.mockRejectedValue(new Error('read unavailable'));
    render(<ProfilePage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('AI settings could not be loaded');
    expect(screen.getByLabelText('Personal API key')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.queryByText('No personal key saved')).not.toBeInTheDocument();
});

it('keeps the Dashboard useful when there are no maps yet', async () => {
    mockParams.set('tab', 'overview');
    render(<ProfilePage />);
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeVisible();
    expect(await screen.findByText('No mind maps yet')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
});

it('reloads existing Dashboard data without triggering a statistics recalculation', async () => {
    mockParams.set('tab', 'overview');
    render(<main><ProfilePage /></main>);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    fireEvent.click(await screen.findByRole('button', { name: 'Reload Stats' }));
    await waitFor(() => expect(mockProfile).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeVisible();
    expect(screen.getAllByRole('main')).toHaveLength(1);
});


it('keeps the original eight metrics and the unlocked achievements', async () => {
    mockParams.set('tab', 'overview');
    mockProfile.mockResolvedValueOnce({ data: { display_name: 'Explorer', unlocked_achievements: ['first_map'], total_images: 4 }, error: null });
    render(<ProfilePage />);
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeVisible();
    for (const label of ['Current', 'All Time', 'Expansions', 'Nodes', 'Avg Nodes', 'Images', 'Streak', 'Study']) {
        expect(screen.getByText(label, { exact: true })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { name: 'Achievements (1)' })).toBeVisible();
    expect(screen.getByText('first map')).toBeVisible();
});

it('uses the same non-wrapping card row for each Profile analytics section', async () => {
    mockParams.set('tab', 'overview');
    mockAnalyticsRows = [{ id: 'm1', mode: 'single', depth: 'low' }];
    render(<ProfilePage />);
    const sections = [
        ['Maps by Mode', 3], ['Maps by Depth', 3], ['Maps by Source Type', 7],
        ['Sub-Maps Statistics', 3], ['Public vs Private', 3], ['Maps by Persona', 4],
    ] as const;
    for (const [name, count] of sections) {
        const region = await screen.findByRole('region', { name });
        const row = within(region).getByRole('list');
        expect(region).toHaveClass('overflow-x-auto');
        expect(row).toHaveClass('flex-nowrap');
        expect(within(row).getAllByRole('listitem')).toHaveLength(count);
        expect(row).not.toHaveTextContent('NaN');
    }
});

it('shows FreeLLMAPI setup and keeps a personal key masked until explicitly revealed', async () => {
    mockParams.set('tab', 'lab');
    render(<ProfilePage />);
    expect(await screen.findByRole('combobox', { name: 'Active AI provider' })).toHaveTextContent('FreeLLMAPI');
    expect(screen.getByLabelText('Endpoint base URL')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Test shared connection' })).toBeVisible();
    const key = screen.getByLabelText('Personal API key');
    expect(key).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(key, { target: { value: 'mock-key-for-test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show API key' }));
    expect(key).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide API key' }));
    expect(key).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
});

it('keeps the Pollinations balance honest when a saved key has no balance result', async () => {
    mockParams.set('tab', 'lab');
    mockAIProvider = 'pollinations';
    mockLoadSettings.mockResolvedValue({ pollinationsApiKey: 'mock-key-for-test' });
    // The component refreshes balance for a saved key.
    mockNoop.mockResolvedValue(undefined);
    render(<ProfilePage />);
    expect(await screen.findByText('Personal key saved')).toBeVisible();
    expect(screen.getByText('Pollen balance')).toBeVisible();
    expect(screen.getByText('Unavailable')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Remove key' })).toBeVisible();
    expect(screen.queryByLabelText('Endpoint base URL')).not.toBeInTheDocument();
});

it('offers self-service deletion and requires a reason and separate confirmation', async () => {
    render(<ProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' });
    const reasons = within(dialog).getByRole('group', { name: /main reason/i });
    expect(within(reasons).getAllByRole('radio')).toHaveLength(9);
    const reason = within(reasons).getByRole('radio', { name: 'Prefer not to say' });
    expect(reason).toBeVisible();
    expect(within(dialog).getByRole('checkbox', { name: /understand this is permanent/i })).not.toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Permanently delete account' })).toBeDisabled();
    fireEvent.click(reason);
    expect(reason).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Permanently delete account' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /understand this is permanent/i }));
    expect(within(dialog).getByRole('button', { name: 'Permanently delete account' })).toBeEnabled();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Delete your account?' })).not.toBeInTheDocument();
});
