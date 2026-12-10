/** A model ID belongs to the provider that supplied it. Never translate it into a paid model on fallback. */
export function mapModel(provider: string, model?: string): string | undefined {
  const hint = model?.trim();
  if (provider === 'freellmapi') {
    return hint && /^auto(?::[a-z0-9_-]+)?$/i.test(hint) ? hint : 'auto';
  }

  if (provider === 'openrouter') {
    return hint && /^[-\w.]+\/[-\w.]+:free$/i.test(hint) ? hint : 'openrouter/free';
  }

  // NVIDIA uses its native capability selection; Pollinations validates any hint against its own catalog.
  if (provider === 'pollinations' && hint && hint !== 'auto') return hint;
  return undefined;
}
