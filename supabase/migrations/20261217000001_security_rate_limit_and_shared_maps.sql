-- P1-1: Restrict check_rate_limit RPC execution to service_role so anon/authenticated
-- clients cannot reset or bypass shared rate limits via direct REST RPC calls.
revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- P2-1: Prevent anonymous callers from overwriting existing anonymously shared maps.
drop policy if exists "Anonymous can update shared maps" on public.shared_mindmaps;
