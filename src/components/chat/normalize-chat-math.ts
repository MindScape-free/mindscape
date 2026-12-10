// Chat providers can emit either dollar-delimited math or TeX's \( … \) / \[ … \].
// Convert the latter before Markdown consumes the backslashes as punctuation escapes.
function isEscaped(text: string, index: number): boolean {
    let run = 0;
    for (let i = index - 1; text[i] === '\\'; i--) run++;
    return run % 2 === 1;
}

export function normalizeChatMath(markdown: string): string {
    if (!markdown.includes('\\(') && !markdown.includes('\\[')) return markdown;

    const tokens = /\\[\\()[\]]|`+|\$+|^ {0,3}~{3,}/gm;
    const parts: string[] = [];
    let copiedTo = 0;
    for (let token = tokens.exec(markdown); token; token = tokens.exec(markdown)) {
        const mark = token[0];
        const start = token.index;
        const after = tokens.lastIndex;
        const lineStart = markdown.lastIndexOf('\n', start - 1) + 1;
        const prefix = markdown.slice(lineStart, start);

        if (mark.startsWith('`') || mark.startsWith('$') || mark.trimStart().startsWith('~')) {
            const symbol = mark.trimStart()[0];
            const runLength = mark.trimStart().length;
            const isFence = symbol !== '$' && runLength >= 3 && /^ {0,3}$/.test(prefix);
            if (isFence) {
                const closing = new RegExp('^ {0,3}' + symbol + '{' + runLength + ',}[ \\t]*\\r?$', 'gm');
                closing.lastIndex = after;
                const fenceEnd = closing.exec(markdown);
                // An unfinished fence during streaming is still code.
                tokens.lastIndex = fenceEnd ? closing.lastIndex : markdown.length;
                continue;
            }
            if (symbol === '~' || isEscaped(markdown, start)) continue;
            const runs = new RegExp(symbol === '$' ? '\\$+' : String.fromCharCode(96) + '+', 'g');
            runs.lastIndex = after;
            // Inline code/math may span lines, but cannot cross a blank paragraph.
            const blankLine = /\r?\n[ \t]*\r?\n/g;
            blankLine.lastIndex = after;
            const paragraphEnd = blankLine.exec(markdown)?.index ?? markdown.length;
            for (let end = runs.exec(markdown); end && end.index < paragraphEnd; end = runs.exec(markdown)) {
                if (end[0].length === runLength && !isEscaped(markdown, end.index)) {
                    tokens.lastIndex = runs.lastIndex;
                    break;
                }
            }
            continue;
        }

        if (mark !== '\\(' && mark !== '\\[') continue;
        if (/^(?: {4}|\t)/.test(prefix)) continue; // Indented Markdown code.
        const display = mark === '\\[';
        const closing = display ? '\\]' : '\\)';
        let end = markdown.indexOf(closing, after);
        // An even number of backslashes before the bracket is a literal escape.
        while (end >= 0) {
            if (!isEscaped(markdown, end)) break;
            end = markdown.indexOf(closing, end + closing.length);
        }
        if (end < 0) continue; // Wait for the rest of the streamed formula.
        const formula = markdown.slice(after, end).trim();
        if (!formula || /\r?\n[ \t]*\r?\n/.test(formula) || (!display && formula.includes('\n'))) continue;
        const afterClose = end + closing.length;
        const nextLine = markdown.indexOf('\n', afterClose);
        const suffix = markdown.slice(afterClose, nextLine < 0 ? undefined : nextLine);
        const inTableRow = prefix.includes('|') || suffix.includes('|');
        const runs = formula.match(/\$+/g) ?? [];
        const delimiter = '$'.repeat(1 + runs.reduce((max, run) => Math.max(max, run.length), 0));
        const replacement = display && !inTableRow
            ? '\n\n' + '$'.repeat(Math.max(2, delimiter.length)) + '\n' + formula + '\n' + '$'.repeat(Math.max(2, delimiter.length)) + '\n\n'
            : delimiter + (inTableRow ? formula.replace(/\s*\r?\n\s*/g, ' ').replace(/(?<!\\)\|/g, '\\|') : formula) + delimiter;
        parts.push(markdown.slice(copiedTo, start), replacement);
        copiedTo = afterClose;
        tokens.lastIndex = afterClose;
    }
    return copiedTo ? parts.join('') + markdown.slice(copiedTo) : markdown;
}
