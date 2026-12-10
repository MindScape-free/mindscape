import { normalizeChatMath } from '@/components/chat/normalize-chat-math';

it('normalizes chat inline math and a displayed equation followed by prose', () => {
    const source = String.raw`Energy \(E_{\rm kin}\) and \(\sigma_v^2\).

Mathematical cue: \[ E_{\rm kin}=\frac{3}{2}M\sigma_v^2 \] When \(t_{\rm diss}\) is short.`;
    expect(normalizeChatMath(source)).toBe([
        'Energy $E_{\\rm kin}$ and $\\sigma_v^2$.',
        '',
        'Mathematical cue: ',
        '',
        '$$',
        'E_{\\rm kin}=\\frac{3}{2}M\\sigma_v^2',
        '$$',
        '',
        ' When $t_{\\rm diss}$ is short.',
    ].join('\n'));
});

it('keeps formulas inside a Markdown table row and escapes the cell divider inside math', () => {
    const source = '| Formula | Effect |\n| --- | --- |\n' + String.raw`| \(c_s\) | \[ |x| \] |`;
    expect(normalizeChatMath(source)).toBe('| Formula | Effect |\n| --- | --- |\n| $c_s$ | $\\|x\\|$ |');
});

it('does not rewrite inline code, arbitrary code fences, or existing dollar math', () => {
    const source = [
        'Literal ' + '``literal ` \\(a\\)``',
        '~~~txt',
        '\\[b\\]',
        '~~~',
        '```python',
        '\\(c\\)',
        '```',
        '$x+\\(y\\)$ and \\(z\\)',
    ].join('\n');
    expect(normalizeChatMath(source)).toBe(source.replace('\\(z\\)', '$z$'));
});

it('leaves incomplete streamed delimiters or intentionally escaped delimiters alone', () => {
    const source = String.raw`Leave \\(x\\) literal, show \(y\), and wait for \[z`;
    expect(normalizeChatMath(source)).toBe(String.raw`Leave \\(x\\) literal, show $y$, and wait for \[z`);
    expect(normalizeChatMath('Example\n~~~txt\n\\(test\\)')).toBe('Example\n~~~txt\n\\(test\\)');
});

it('preserves regular links, prices, and inline math with a literal dollar', () => {
    const source = String.raw`A [reference](https://example.com) costs $5; \(5\ \mathrm{\$}\).`;
    expect(normalizeChatMath(source)).toBe(String.raw`A [reference](https://example.com) costs $5; $$5\ \mathrm{\$}$$.`);
});
