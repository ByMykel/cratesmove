import type { TradeStatus } from '@/types/steam';
import { t } from '@/i18n';

export function statusLabel(status: TradeStatus): string {
  return t(`status.${status}`);
}

/** Format a trade-hold expiry as Steam does, e.g. `Jun 11, 2026 (7:00:00) GMT`. */
export function formatHoldExpiry(tradeHoldExpires: string): string {
  const d = new Date(tradeHoldExpires);
  const month = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const day = d.getUTCDate();
  const year = d.getUTCFullYear();
  const h = d.getUTCHours();
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  const s = String(d.getUTCSeconds()).padStart(2, '0');
  return `${month} ${day}, ${year} (${h}:${m}:${s}) GMT`;
}

/** Tooltip text explaining why an item can't be moved. */
export function statusTitle(
  status: TradeStatus | 'mixed',
  tradeHoldExpires?: string | null,
): string | null {
  if (status === 'market_listed') {
    return t('status.marketListedTitle');
  }
  if (status === 'trade_protected') {
    return tradeHoldExpires
      ? t('status.tradeHoldUntilTitle', { date: formatHoldExpiry(tradeHoldExpires) })
      : t('status.tradeHoldTitle');
  }
  return null;
}
