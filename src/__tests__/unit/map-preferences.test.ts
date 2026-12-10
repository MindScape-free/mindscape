import type { SupabaseClient } from '@supabase/supabase-js';
import { loadAccountMapPreferences, readMapPreferences, resolveSelectedDepth, saveAccountProfilePreference } from '@/lib/map-preferences';

function mockProfile(existing: unknown, result: { data: unknown; error: unknown } = { data: {}, error: null }) {
    const maybeSingle = jest.fn().mockResolvedValue({ data: existing, error: null });
    const single = jest.fn().mockResolvedValue(result);
    const query = { select: jest.fn(), eq: jest.fn(), update: jest.fn(), insert: jest.fn(), maybeSingle, single };
    for (const key of ['select', 'eq', 'update', 'insert'] as const) query[key].mockReturnValue(query);
    const client = { from: jest.fn().mockReturnValue(query) } as unknown as SupabaseClient;
    return { client, query };
}

it('normalizes old stored names and uses safe defaults for unknown preferences', () => {
    expect(readMapPreferences({ defaultMapView: 'map', defaultDepth: 'deep' })).toEqual({ defaultMapView: 'branch', defaultDepth: 'detailed', defaultAIPersona: 'teacher', preferredLanguage: 'en' });
    expect(readMapPreferences({ default_map_view: 'collapsed', defaultMapView: 'branch', defaultDepth: 'unknown' })).toEqual({ defaultMapView: 'explore', defaultDepth: 'auto', defaultAIPersona: 'teacher', preferredLanguage: 'en' });
    expect(readMapPreferences(null)).toEqual({ defaultMapView: 'explore', defaultDepth: 'auto', defaultAIPersona: 'teacher', preferredLanguage: 'en' });
});

it('only uses automatic depth rules on Auto', () => {
    const automatic = jest.fn(() => 'detailed' as const);
    expect(resolveSelectedDepth('quick', automatic)).toBe('quick');
    expect(automatic).not.toHaveBeenCalled();
    expect(resolveSelectedDepth('auto', automatic)).toBe('detailed');
});

it('updates only the signed-in account row and preserves other preference fields', async () => {
    const saved = { default_depth: 'balanced', defaultDepth: 'balanced', default_map_view: 'branch', custom: { example: true } };
    const { client, query } = mockProfile({ preferences: { ...saved, default_depth: 'quick' } }, { data: { preferences: saved }, error: null });
    await expect(saveAccountProfilePreference(client, 'account', 'defaultDepth', 'balanced')).resolves.toEqual({ defaultDepth: 'balanced', defaultMapView: 'branch', defaultAIPersona: 'teacher', preferredLanguage: 'en' });
    expect(query.update).toHaveBeenCalledWith({ preferences: saved });
    expect(query.eq).toHaveBeenCalledWith('user_id', 'account');
    expect(query.insert).not.toHaveBeenCalled();
});

it('inserts the minimal profile when needed and does not report success on a rejected write', async () => {
    const { client, query } = mockProfile(null, { data: null, error: { message: 'Write rejected' } });
    await expect(saveAccountProfilePreference(client, 'account', 'defaultMapView', 'branch')).rejects.toMatchObject({ message: 'Write rejected' });
    expect(query.insert).toHaveBeenCalledWith({ user_id: 'account', preferences: { default_map_view: 'branch', defaultMapView: 'branch' } });
});

it('reads the account-scoped preference even on an independent client', async () => {
    const { client, query } = mockProfile({ preferences: { default_map_view: 'branch', default_depth: 'low', preferred_language: 'hi' } });
    await expect(loadAccountMapPreferences(client, 'account')).resolves.toEqual({ defaultMapView: 'branch', defaultDepth: 'quick', defaultAIPersona: 'teacher', preferredLanguage: 'hi' });
    expect(query.select).toHaveBeenCalledWith('preferences');
    expect(query.eq).toHaveBeenCalledWith('user_id', 'account');
});
