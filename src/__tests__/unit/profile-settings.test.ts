import { normalizeProfileBaseUrl, normalizeProfileTab, profileSourceLink, saveProfileDisplayName } from '@/lib/profile-settings';
import { saveUserApiKey, saveUserProvider, saveUserTextModel, deleteUserFreeLlmApiConfig } from '@/lib/supabase-db';

const failedWrite = { message: 'write denied' };

it.each(['lab', 'preferences', 'security'])('opens valid Profile tab %s', tab => {
    expect(normalizeProfileTab(tab)).toBe(tab);
});
it('falls back to Dashboard for invalid tabs and rejects unsafe source links', () => {
    expect(normalizeProfileTab('missing')).toBe('overview');
    expect(profileSourceLink('javascript:void(0)')).toBeUndefined();
    expect(profileSourceLink('https://a:b@example.com')).toBeUndefined();
    expect(profileSourceLink('https://example.com/source')).toBe('https://example.com/source');
});
it('rejects malformed provider URLs and normalizes valid settings', () => {
    expect(normalizeProfileBaseUrl(' https://provider.example/v1/ ')).toBe('https://provider.example/v1');
    expect(normalizeProfileBaseUrl('http://localhost:3100/v1/')).toBe('http://localhost:3100/v1');
    expect(() => normalizeProfileBaseUrl('http://provider.example/v1')).toThrow();
    expect(() => normalizeProfileBaseUrl('https://provider.example/v1?option=1')).toThrow();
});

it('does not report a display-name change when the account write failed', async () => {
    const single = jest.fn().mockResolvedValue({ data: null, error: failedWrite });
    const from = jest.fn(() => ({ update: () => ({ eq: () => ({ select: () => ({ single }) }) }) }));
    await expect(saveProfileDisplayName({ from } as never, 'u', 'New name')).rejects.toEqual(failedWrite);
    expect(from).toHaveBeenCalledTimes(1);
});
it('checks that the display name was saved to both account and profile', async () => {
    const update = jest.fn().mockReturnValue({ eq: () => ({ select: () => ({ single: async () => ({ data: { id: 'u' } }) }) }) });
    const upsert = jest.fn().mockReturnValue({ select: () => ({ single: async () => ({ data: { display_name: 'New name' } }) }) });
    const from = jest.fn((table: string) => table === 'users' ? { update } : { upsert });
    await expect(saveProfileDisplayName({ from } as never, 'u', ' New name ')).resolves.toBe('New name');
    expect(update).toHaveBeenCalledWith({ display_name: 'New name' });
    expect(upsert).toHaveBeenCalledWith({ user_id: 'u', display_name: 'New name' }, { onConflict: 'user_id' });
});
it('saves the model on its own without writing keys and leaves existing models alone on key save', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const client = { from: () => ({ upsert }) } as never;
    await saveUserTextModel(client, 'u', 'auto');
    expect(upsert).toHaveBeenLastCalledWith({ user_id: 'u', text_model: 'auto' }, { onConflict: 'user_id' });
    await saveUserApiKey(client, 'u', 'test-key');
    expect(upsert.mock.lastCall?.[0]).not.toHaveProperty('text_model');
});
it('reports denied provider writes and missing-schema disconnect errors', async () => {
    const missingColumn = { message: 'freellmapi_api_key does not exist' };
    const client = { from: () => ({
        upsert: async () => ({ error: failedWrite }),
        update: () => ({ eq: async () => ({ error: missingColumn }) }),
    }) } as never;
    await expect(saveUserProvider(client, 'u', 'openrouter')).rejects.toEqual(failedWrite);
    await expect(deleteUserFreeLlmApiConfig(client, 'u')).rejects.toEqual(missingColumn);
});
