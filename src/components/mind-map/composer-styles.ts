/**
 * Single visual language for the hero composer.
 *
 * Every mode (Create / Compare / Combine) renders the same anatomy:
 * well → bordered field → 32px control row → 40px primary action.
 * Keep these tokens as the only source of composer styling so the
 * modes cannot drift apart again.
 */

export const COMPOSER_WELL_CLASS =
  'neural-glass-inset rounded-[1.35rem] p-2.5 max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none max-sm:focus-within:shadow-none sm:p-3';

export const COMPOSER_FIELD_CLASS =
  'w-full h-12 rounded-xl border border-white/[0.07] bg-black/25 px-3 caret-violet-400 text-foreground placeholder:text-muted-foreground text-base font-medium max-sm:h-14 max-sm:border-white/10 max-sm:bg-black/30 outline-none transition-colors focus:border-primary/40 focus:bg-black/35 focus:ring-1 focus:ring-primary/20 disabled:opacity-50 disabled:cursor-not-allowed';

export const COMPOSER_CONTROL_CLASS =
  'inline-flex shrink-0 items-center gap-1.5 h-8 px-2.5 rounded-lg border border-white/[0.06] bg-white/[0.03] text-[11px] font-semibold text-muted-foreground transition-colors hover:border-white/10 hover:bg-white/[0.06] hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed max-sm:h-11 max-sm:gap-1 max-sm:border-transparent max-sm:bg-transparent max-sm:px-1.5 max-sm:text-[11px] max-sm:whitespace-nowrap';

export const COMPOSER_CHIP_CLASS =
  'inline-flex items-center gap-1 h-8 pl-2.5 pr-1 rounded-lg bg-primary/15 border border-primary/25 text-[11px] font-semibold text-violet-100 max-w-[190px]';

export const COMPOSER_CTA_CLASS =
  'neural-glass-btn-primary h-10 px-4 rounded-lg text-white font-semibold text-sm flex items-center justify-center gap-2 shrink-0 select-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none max-sm:h-11 max-sm:rounded-xl max-sm:disabled:bg-none max-sm:disabled:bg-white/[0.075] max-sm:disabled:border-white/[0.07] max-sm:disabled:text-zinc-400 max-sm:disabled:opacity-100';
