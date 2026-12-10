'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function ResetPasswordPage() {
    const { supabase, user, recoveryUserId, isUserLoading } = useAuth();
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [saving, setSaving] = useState(false);
    const [updated, setUpdated] = useState(false);
    const [error, setError] = useState('');
    const canReset = Boolean(supabase && user && user.id === recoveryUserId);

    const save = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!canReset || !supabase || saving) return;
        if (password.length < 6 || password !== confirm) {
            setError('Use at least 6 characters and enter the same password twice.');
            return;
        }
        setSaving(true);
        setError('');
        try {
            const result = await supabase.auth.updateUser({ password });
            if (result.error || !result.data.user) throw result.error || new Error('Password update was not confirmed.');
            setPassword('');
            setConfirm('');
            setUpdated(true);
        } catch {
            setError('Could not update your password. Try a different password or request a new link.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="flex min-h-[calc(100dvh-var(--navbar-height))] items-center justify-center p-5">
            <Card className="w-full max-w-md space-y-5 p-7">
                <h1 className="text-2xl font-bold">{updated ? 'Password updated' : 'Reset your password'}</h1>
                {isUserLoading ? <p role="status">Checking your reset link...</p> : updated ? (
                    <Button asChild><Link href="/profile?tab=security">Back to Security</Link></Button>
                ) : canReset || saving ? (
                    <form onSubmit={save} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="new-password">New password</Label>
                            <Input id="new-password" type="password" autoComplete="new-password" minLength={6} required value={password} onChange={event => setPassword(event.target.value)} disabled={saving} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirm-new-password">Confirm password</Label>
                            <Input id="confirm-new-password" type="password" autoComplete="new-password" minLength={6} required value={confirm} onChange={event => setConfirm(event.target.value)} disabled={saving} />
                        </div>
                        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                        <Button disabled={saving} type="submit">{saving ? 'Saving...' : 'Save password'}</Button>
                    </form>
                ) : (
                    <>
                        <p className="text-muted-foreground">This link is missing, expired, or was opened in a different browser. Request a new link and open it in the same browser.</p>
                        <Button asChild><Link href={user ? '/profile?tab=security' : '/login'}>{user ? 'Back to Security' : 'Back to sign in'}</Link></Button>
                    </>
                )}
            </Card>
        </div>
    );
}
