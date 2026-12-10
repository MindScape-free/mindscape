import { CHANGELOG_DATA, CHANGELOG_ENTRIES, CURRENT_VERSION, LATEST_RELEASE } from '@/lib/changelog-data';

describe('changelog notes', () => {
    it('publishes the dated release first with the same slug and version used for update notices', () => {
        expect(CHANGELOG_ENTRIES[0]).toBe(LATEST_RELEASE);
        expect(CHANGELOG_DATA[0]).toBe(LATEST_RELEASE);
        expect(LATEST_RELEASE).toMatchObject({
            slug: 'canvas-tour-compare-and-image-updates',
            version: '1.8.0',
            date: 'December 10, 2026',
        });
        expect(CURRENT_VERSION).toBe(LATEST_RELEASE.version);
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
