import type { SupabaseClient } from '@supabase/supabase-js';
import { agentBackendUrl, agentRequest } from './agent-backend';

export const DEFAULT_FREE_LLM_BASE_URL = 'http://127.0.0.1:31415/v1';

export function normalizeProfileBaseUrl(value: string) {
    const url = new URL(value.trim() || DEFAULT_FREE_LLM_BASE_URL);
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
        throw new Error('Use a plain HTTPS base URL, or your local FreeLLMAPI address.');
    }
    return url.href.replace(/\/+$/, '');
}

export function normalizeProfileTab(tab: string | null): 'overview' | 'lab' | 'preferences' | 'security' {
    if (tab === 'lab' || tab === 'preferences' || tab === 'security') return tab;
    return 'overview';
}

export async function saveProfileDisplayName(client: SupabaseClient, userId: string, input: string): Promise<string> {
    const name = input.trim();
    if (!name || name.length > 80) throw new Error('Enter a name between 1 and 80 characters.');
    if(process.env.NEXT_PUBLIC_AGENT_DATA_ENABLED==='true' && agentBackendUrl){
        const {data:{session},error}=await client.auth.getSession();
        if(error||!session||session.user.id!==userId)throw new Error('Authentication required.');
        const result=await agentRequest('/v1/users/me/profile',session.access_token,{method:'PATCH',body:JSON.stringify({display_name:name})});
        return (await result.json()).display_name;
    }
    // Recalculation reads the users row, while Profile reads user_profiles.
    const account = await client.from('users').update({ display_name: name }).eq('id', userId).select('id').single();
    if (account.error || !account.data) throw account.error || new Error('The account name could not be saved.');
    const profile = await client.from('user_profiles').upsert({ user_id: userId, display_name: name }, { onConflict: 'user_id' }).select('display_name').single();
    if (profile.error || profile.data?.display_name !== name) throw profile.error || new Error('The profile name could not be verified.');
    return name;
}

export function profileSourceLink(value: unknown): string | undefined {
    if (typeof value !== 'string') return;
    try {
        const url = new URL(value);
        if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href;
    } catch { /* invalid or non-link source */ }
}
