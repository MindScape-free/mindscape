import { CHANGELOG_DATA, CHANGELOG_ENTRIES, UNRELEASED_UPDATE } from '@/lib/changelog-data';

describe('changelog notes', () => {
    it('keeps the unreleased update addressable without announcing it as a released version', () => {
        expect(CHANGELOG_ENTRIES[0]).toBe(UNRELEASED_UPDATE);
        expect(UNRELEASED_UPDATE.status).toBe('unreleased');
        expect(UNRELEASED_UPDATE).not.toHaveProperty('version');
        expect(UNRELEASED_UPDATE).not.toHaveProperty('date');
        expect(CHANGELOG_DATA.map(({ slug }) => slug)).not.toContain(UNRELEASED_UPDATE.slug);
    });

    it('keeps the existing history and links intact', () => {
        expect(CHANGELOG_ENTRIES.slice(1).map(({ slug }) => slug)).toEqual([
            'admin-suite-faq-quick-start',
            'explanation-dialog-chat-rework',
            'feedback-profile-pollination-sync',
            'modernization-analytics-reliability',
            'multi-source-auto-depth',
            'library-badge-youtube-fix',
            'pdf-mastery-ai-image-lab',
            'intelligence-engine-overhaul',
            'quantum-navigation-skeletons',
            'nested-maps-miller-columns',
            'visual-polish-stability',
        ]);
        expect(new Set(CHANGELOG_ENTRIES.map(({ slug }) => slug)).size).toBe(CHANGELOG_ENTRIES.length);
    });
});
