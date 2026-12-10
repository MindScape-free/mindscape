/** Supabase integration suites write temporary accounts and must never use a hosted project. */
export function isDisposableSupabaseUrl(value?: string): boolean {
  if (!value) return false;
  try {
    const target = new URL(value);
    return ['http:', 'https:'].includes(target.protocol)
      && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
      && !target.username && !target.password;
  } catch {
    return false;
  }
}
