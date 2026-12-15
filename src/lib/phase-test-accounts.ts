interface AccountIdentity {
  id: string;
  email: string | null;
  display_name: string | null;
  is_admin: boolean | null;
}

/** Keep numbered Phase integration fixtures out of user totals, not access checks. */
export function isPhaseTestAccount(account: AccountIdentity, configuredAdmins: ReadonlySet<string>): boolean {
  return account.is_admin !== true
    && !configuredAdmins.has(account.id)
    && /^phase/i.test(account.display_name ?? '')
    && /^phase[0-9]+[-_.][^@]*@example\.com$/i.test(account.email ?? '');
}
