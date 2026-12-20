import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function PollinationsKeySetup({ inOnboarding = false }: { inOnboarding?: boolean }) {
    return (
        <div className="space-y-2 rounded-xl border border-border bg-card p-3">
            <p className="text-sm font-medium">Create a Quest-only key</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
                In Pollinations, choose <strong>Secret key</strong> and turn on <strong>Quest balance only</strong>.
                Leave Budget and Expiry blank for no limit and no expiry, or set your own.
            </p>
            {!inOnboarding && <p className="text-xs leading-relaxed text-muted-foreground">
                Keep <strong>Generate</strong> enabled and allow <strong>See balance, usage, earnings and quests</strong> so MindScape can verify the key.
                Account management and sandbox access aren&apos;t needed.
            </p>}
            <Button asChild size="sm" variant="outline">
                <a href="https://enter.pollinations.ai/keys" target="_blank" rel="noopener noreferrer">
                    Open Pollinations Keys <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
            </Button>
            <p className="text-xs leading-relaxed text-muted-foreground">
                After clicking Create, copy the key and use <strong>Verify and save</strong>
                {inOnboarding ? (
                    <> in <Link href="/profile?tab=lab" className="font-medium text-primary underline">Profile &rarr; AI Lab</Link> after selecting Pollinations.</>
                ) : ' here.'}
            </p>
        </div>
    );
}
