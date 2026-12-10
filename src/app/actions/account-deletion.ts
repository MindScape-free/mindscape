'use server';

import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getVerifiedAccountSession } from '@/lib/require-auth';
import { isAccountExitReason } from '@/lib/account-deletion';

type AccountDeletionResult = { success: true } | {
    success: false;
    error: string;
    reauthenticate?: boolean;
};

export async function deleteOwnAccountAction(input: {
    reason: string;
    confirmed: boolean;
}): Promise<AccountDeletionResult> {
    if (input?.confirmed !== true || !isAccountExitReason(input.reason)) {
        return { success: false, error: 'Choose a reason and confirm that you want to delete your account.' };
    }

    try {
        const session = await getVerifiedAccountSession();
        if (!session?.recent) {
            return { success: false, reauthenticate: true, error: 'Sign in again to confirm this is your account, then retry.' };
        }

        // The target is always the verified session user, never a client-supplied ID.
        const { data, error } = await getSupabaseAdmin().rpc('delete_account_and_record_exit', {
            p_account_id: session.userId,
            p_reason: input.reason,
        });
        if (error || data !== true) {
            if (error?.code === 'PGRST202' || error?.code === '42883') {
                return { success: false, error: 'Account deletion is not set up on this server yet. Your account was not deleted.' };
            }
            console.error('[Account deletion] Database did not confirm deletion:', error?.code || 'missing confirmation');
            return { success: false, error: 'We could not confirm deletion. Try signing in again before retrying.' };
        }
        return { success: true };
    } catch {
        return { success: false, error: 'We could not confirm deletion. Try signing in again before retrying.' };
    }
}
