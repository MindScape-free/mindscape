import type { SupabaseClient } from '@supabase/supabase-js';
import { languages } from '@/lib/languages';

export const CANVAS_VIEW_OPTIONS = [
    { id: 'explore', label: 'Explore View' },
    { id: 'branch', label: 'Branch View' },
] as const;

export const MAP_DEPTH_OPTIONS = [
    { id: 'auto', label: 'Auto' },
    { id: 'quick', label: 'Quick' },
    { id: 'balanced', label: 'Balanced' },
    { id: 'detailed', label: 'Detailed' },
] as const;

export type CanvasViewPreference = typeof CANVAS_VIEW_OPTIONS[number]['id'];
export type MapDepthPreference = typeof MAP_DEPTH_OPTIONS[number]['id'];
export type MapDepth = Exclude<MapDepthPreference, 'auto'>;
export type MapPersona = 'teacher' | 'concise' | 'creative' | 'sage';
export type Preferences = {
    defaultMapView: CanvasViewPreference;
    defaultDepth: MapDepthPreference;
    defaultAIPersona: MapPersona;
    preferredLanguage: string;
    defaultMapAgentId?: string;
    defaultMapAgentName?: string;
};

export const DEFAULT_MAP_PREFERENCES: Preferences = { defaultMapView: 'explore', defaultDepth: 'auto', defaultAIPersona: 'teacher', preferredLanguage: 'en' };

export function normalizeMapPersona(value: unknown): MapPersona {
    const persona = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (persona === 'sage' || persona === 'cognitive sage') return 'sage';
    if (persona === 'creative' || persona === 'concise') return persona;
    return 'teacher';
}

export function normalizeCanvasView(value: unknown): CanvasViewPreference {
    return value === 'branch' || value === 'map' ? 'branch' : 'explore';
}

export function normalizeMapDepth(value: unknown): MapDepthPreference {
    if (value === 'quick' || value === 'low') return 'quick';
    if (value === 'balanced' || value === 'medium') return 'balanced';
    if (value === 'detailed' || value === 'deep') return 'detailed';
    return 'auto';
}

export function resolveSelectedDepth(selection: MapDepthPreference, automatic: () => MapDepth): MapDepth {
    return selection === 'auto' ? automatic() : selection;
}

export function readMapPreferences(raw: unknown): Preferences {
    const values = preferenceRecord(raw);
    const language = values.preferred_language ?? values.preferredLanguage;
    const rawAgentId = values.default_map_agent_id ?? values.defaultMapAgentId;
    const rawAgentName = values.default_map_agent_name ?? values.defaultMapAgentName;
    const defaultMapAgentId = typeof rawAgentId === 'string' && rawAgentId.trim() ? rawAgentId.trim() : undefined;
    const defaultMapAgentName = defaultMapAgentId && typeof rawAgentName === 'string' && rawAgentName.trim()
        ? rawAgentName.trim()
        : undefined;
    return {
        preferredLanguage: languages.some(option => option.code === language) ? String(language) : 'en',
        defaultMapView: normalizeCanvasView(values.default_map_view ?? values.defaultMapView),
        defaultDepth: normalizeMapDepth(values.default_depth ?? values.defaultDepth),
        defaultAIPersona: normalizeMapPersona(values.default_ai_persona ?? values.defaultAIPersona),
        ...(defaultMapAgentId ? { defaultMapAgentId } : {}),
        ...(defaultMapAgentName ? { defaultMapAgentName } : {}),
    };
}

function preferenceRecord(raw: unknown): Record<string, unknown> {
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
}

export async function loadAccountMapPreferences(client: SupabaseClient, userId: string): Promise<Preferences> {
    const { data, error } = await client.from('user_profiles').select('preferences').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    return readMapPreferences(data?.preferences);
}

type PreferenceKey = keyof Preferences;
const fields: Record<PreferenceKey, string> = {
    preferredLanguage: 'preferred_language',
    defaultAIPersona: 'default_ai_persona',
    defaultMapView: 'default_map_view',
    defaultDepth: 'default_depth',
    defaultMapAgentId: 'default_map_agent_id',
    defaultMapAgentName: 'default_map_agent_name',
};

/** Preserve preferences unknown to the current UI and update the authoritative profile only after a fresh read. */
export async function saveAccountProfilePreferences(
    client: SupabaseClient,
    userId: string,
    updates: Partial<Record<PreferenceKey, string | null | undefined>>,
) {
    const { data, error } = await client.from('user_profiles').select('preferences').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    const preferences: Record<string, unknown> = { ...preferenceRecord(data?.preferences) };
    for (const [rawKey, rawValue] of Object.entries(updates)) {
        const key = rawKey as PreferenceKey;
        if (!fields[key]) continue;
        if (rawValue === null || rawValue === undefined || rawValue === '') {
            delete preferences[fields[key]];
            delete preferences[key];
        } else {
            preferences[fields[key]] = rawValue;
            preferences[key] = rawValue;
        }
    }
    const table = client.from('user_profiles');
    const save = data
        ? table.update({ preferences }).eq('user_id', userId)
        : table.insert({ user_id: userId, preferences });
    const result = await save.select('preferences').single();
    if (result.error || !result.data) throw result.error || new Error('No profile preference was saved.');
    return readMapPreferences(result.data.preferences);
}

/** Preserve preferences unknown to the current UI and update a single preference key. */
export async function saveAccountProfilePreference(client: SupabaseClient, userId: string, key: PreferenceKey, value: string) {
    return saveAccountProfilePreferences(client, userId, { [key]: value });
}
