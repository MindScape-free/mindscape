import assert from 'node:assert/strict';
import test from 'node:test';
import { missingTourReview, parseGitChanges } from './check-canvas-tour-sync.mjs';

const changed = (path, status = 'M') => ({ path, status });

test('asks for review on a Canvas action change without tour evidence', () => {
    const path = 'src/components/mind-map/leaf-node-card.tsx';
    assert.deepEqual(missingTourReview([changed(path)]), [path]);
});

test('accepts either a tour update or a documentation review note', () => {
    for (const review of ['src/lib/mindscape-tour.ts', 'docs/MINDSCAPE_CANVAS_TOUR.md']) {
        assert.deepEqual(missingTourReview([changed('src/components/mind-map/compare-view.tsx'), changed(review)]), []);
    }
});

test('ignores unrelated changes and does not accept deletion as a review', () => {
    assert.deepEqual(missingTourReview([changed('src/app/admin/page.tsx'), changed('README.md')]), []);
    const path = 'src/app/canvas/page.tsx';
    assert.deepEqual(missingTourReview([changed(path), changed('docs/MINDSCAPE_CANVAS_TOUR.md', 'D')]), [path]);
});

test('parses NUL-delimited Git paths with spaces and removed entries', () => {
    assert.deepEqual(parseGitChanges('M\0src/a b.ts\0D\0src/b.ts\0'), [changed('src/a b.ts'), changed('src/b.ts', 'D')]);
    assert.throws(() => parseGitChanges('M\0'), /unexpected/);
});
