import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Keep this list aligned with what the public tour actually demonstrates.
const toured = [
    /^src\/app\/(?:HomeClient\.tsx|canvas\/(?:CanvasClient|page)\.tsx)$/,
    /^src\/components\/home\/(?:mindscape-canvas-tour|source-type-cards)\.tsx$/,
    /^src\/components\/mind-map\.tsx$/,
    /^src\/components\/mind-map\/(?:mind-map-(?:toolbar|accordion|tree-view)\.tsx|branch-(?:view\.module\.css|export.*)|leaf-node-card(?:\.tsx|\.module\.css)|ask-in-chat-menu(?:\.tsx|\.module\.css)|canvas-action-icons\.ts|compare-view\.tsx|explanation-dialog\.tsx)$/,
    /^src\/components\/(?:chat-panel\.tsx|image-gallery-dialog\.tsx|nested-maps-dialog\.tsx|ghost-signup-banner\.tsx)$/,
    /^src\/components\/chat\/(?:markdown-renderer\.tsx|remark-chat-media-links\.ts)$/,
    /^src\/lib\/(?:mind-map-expansion|nested-maps-group|ghost-storage)\.ts$/,
];
const reviewFiles = new Set(['src/lib/mindscape-tour.ts', 'docs/MINDSCAPE_CANVAS_TOUR.md']);

export function missingTourReview(changes) {
    if (changes.some(({ path, status }) => reviewFiles.has(path) && /^[AM]$/.test(status))) return [];
    return changes.map(({ path }) => path).filter(path => toured.some(pattern => pattern.test(path)));
}

export function parseGitChanges(output) {
    const fields = output.split('\0');
    if (fields.at(-1) === '') fields.pop();
    if (fields.length % 2 !== 0) throw new Error('Git returned an unexpected change list.');
    const changes = [];
    for (let i = 0; i < fields.length; i += 2) changes.push({ status: fields[i], path: fields[i + 1] });
    return changes;
}

function gitChanges(args) {
    return parseGitChanges(execFileSync('git', ['diff', '--name-status', '-z', '--no-renames', ...args, '--'], { encoding: 'utf8' }));
}

function run([mode, base, head]) {
    let changes;
    if (mode === '--staged' && !base && !head) {
        changes = gitChanges(['--cached']);
    } else if (mode === '--range' && [base, head].every(sha => /^[0-9a-f]{40,64}$/i.test(sha ?? ''))) {
        if (/^0+$/.test(base)) {
            console.log('Canvas tour review: no previous ref for this first push.');
            return 0;
        }
        // Compare from the shared ancestor so an out-of-date PR is not blamed
        // for tour-related edits made on main after the feature branch began.
        const ancestor = execFileSync('git', ['merge-base', base, head], { encoding: 'utf8' }).trim();
        changes = gitChanges([ancestor, head]);
    } else {
        throw new Error('Use --staged or --range <full-base-commit> <full-head-commit>.');
    }

    const missing = missingTourReview(changes);
    if (!missing.length) {
        console.log('Canvas tour review check passed.');
        return 0;
    }
    console.error('Canvas tour review required for:\n' + missing.map(path => '  - ' + path).join('\n'));
    console.error('Update the tour sample, or record what you reviewed in docs/MINDSCAPE_CANVAS_TOUR.md. Include it in the same change.');
    return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        process.exitCode = run(process.argv.slice(2));
    } catch (err) {
        console.error('Could not check Canvas tour review:', err.message);
        process.exitCode = 1;
    }
}
