type InsightSource = { insight?: string; thought?: string };
type ChildSummary = { name?: string };

export function nodeInsight(node: InsightSource, children: readonly ChildSummary[] = []) {
  const insight = typeof node.insight === 'string' ? node.insight.trim() : '';
  if (insight) return { text: insight, isInsight: true };
  const thought = typeof node.thought === 'string' ? node.thought.trim() : '';
  if (thought) return { text: thought, isInsight: false };
  const names = (Array.isArray(children) ? children : []).flatMap(child => {
    const name = typeof child?.name === 'string' ? child.name.replace(/\[\d+\]/g, '').trim() : '';
    return name ? [name] : [];
  });
  if (!names.length) return undefined;
  const shown = names.slice(0, 3);
  const remaining = names.length - shown.length;
  return { text: `Covers ${shown.join(', ')}${remaining ? ` and ${remaining} more` : ''}.`, isInsight: false };
}
