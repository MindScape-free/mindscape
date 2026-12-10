export const ACCOUNT_EXIT_REASONS = [
    ['no_longer_needed', 'I no longer need it'],
    ['hard_to_use', 'It was hard to use'],
    ['map_quality', 'The generated maps weren’t useful'],
    ['technical_issues', 'It was slow or had bugs'],
    ['missing_features', 'I needed a feature it didn’t have'],
    ['switched_tool', 'I switched to another tool'],
    ['privacy', 'I want to remove my data'],
    ['other', 'Other'],
    ['prefer_not_to_say', 'Prefer not to say'],
] as const;

export type AccountExitReason = typeof ACCOUNT_EXIT_REASONS[number][0];

export function isAccountExitReason(value: unknown): value is AccountExitReason {
    return ACCOUNT_EXIT_REASONS.some(([code]) => code === value);
}

export function hasRecentAuthentication(amr: unknown, now = Math.floor(Date.now() / 1000)) {
    return Array.isArray(amr) && amr.some(entry => {
        const timestamp: unknown = entry?.timestamp;
        return typeof timestamp === 'number' && Number.isSafeInteger(timestamp)
            && timestamp <= now + 30 && timestamp >= now - 10 * 60;
    });
}
