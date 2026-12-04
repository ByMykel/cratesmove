import { ref, readonly, watch } from 'vue';
import type { PriceData, InventoryItem } from '@/types/steam';
import { useSettings, type PriceSource } from '@/composables/useSettings';
import { fetchUrl } from '@app/preload';

const CSGOTRADER_URL = 'https://prices.csgotrader.app/latest';
const CSFLOAT_URL = 'https://csfloat.com/api/v1/listings/price-list';
const RATES_URL = `${CSGOTRADER_URL}/exchange_rates.json`;
const RATES_CACHE_KEY = 'cs2-exchange-rates';
const CACHE_TTL = 6 * 60 * 60 * 1000; // 6 hours

const priceMap = ref<Record<string, number>>({});
const updatedAt = ref<string | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const rates = ref<Record<string, number>>({});

const { priceSource, currency } = useSettings();

// Old cache from the discontinued self-hosted Steam price file
localStorage.removeItem('cs2-prices-cache-steam');

initRates();
initForSource(priceSource.value);

watch(priceSource, newSource => {
  initForSource(newSource);
});

interface CacheEntry<T> {
  data: T;
  cachedAt: number;
}

function cacheKey(source: PriceSource): string {
  return `cs2-prices-v2-${source}`;
}

function readCache<T>(key: string): CacheEntry<T> | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T) {
  try {
    const entry: CacheEntry<T> = { data, cachedAt: Date.now() };
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Storage full or unavailable — ignore
  }
}

function isFresh(entry: CacheEntry<unknown>): boolean {
  return Date.now() - entry.cachedAt <= CACHE_TTL;
}

function applyData(data: PriceData) {
  priceMap.value = data.prices;
  updatedAt.value = data.metadata.updated_at;
}

function toPriceData(prices: Record<string, number>): PriceData {
  return {
    metadata: {
      updated_at: new Date().toISOString(),
      currency: 'USD',
      item_count: Object.keys(prices).length,
    },
    prices,
  };
}

// csgotrader.app files are keyed by market_hash_name with prices in USD dollars
function fromCsgoTrader<T>(
  raw: Record<string, T>,
  pick: (entry: T) => number | null | undefined,
): PriceData {
  const prices: Record<string, number> = {};
  for (const [name, entry] of Object.entries(raw)) {
    const dollars = entry ? pick(entry) : null;
    if (typeof dollars === 'number' && dollars > 0) prices[name] = Math.round(dollars * 100);
  }
  return toPriceData(prices);
}

async function fetchJson<T>(url: string): Promise<T> {
  return JSON.parse(await fetchUrl(url));
}

interface SteamEntry {
  last_24h: number | null;
  last_7d: number | null;
  last_30d: number | null;
  last_90d: number | null;
}

interface SkinportEntry {
  starting_at: number | null;
  suggested_price: number | null;
}

interface Buff163Entry {
  starting_at?: { price?: number | null };
}

async function fetchSteam(): Promise<PriceData> {
  const raw = await fetchJson<Record<string, SteamEntry>>(`${CSGOTRADER_URL}/steam.json`);
  return fromCsgoTrader(raw, e => e.last_24h ?? e.last_7d ?? e.last_30d ?? e.last_90d);
}

async function fetchSkinport(): Promise<PriceData> {
  const raw = await fetchJson<Record<string, SkinportEntry>>(`${CSGOTRADER_URL}/skinport.json`);
  return fromCsgoTrader(raw, e => e.starting_at ?? e.suggested_price);
}

async function fetchBuff163(): Promise<PriceData> {
  const raw = await fetchJson<Record<string, Buff163Entry>>(`${CSGOTRADER_URL}/buff163.json`);
  return fromCsgoTrader(raw, e => e.starting_at?.price);
}

async function fetchCSFloat(): Promise<PriceData> {
  const items = await fetchJson<{ market_hash_name: string; min_price: number }[]>(CSFLOAT_URL);
  const prices: Record<string, number> = {};
  for (const item of items) {
    prices[item.market_hash_name] = Math.round(item.min_price);
  }
  return toPriceData(prices);
}

const fetchers: Record<PriceSource, () => Promise<PriceData>> = {
  steam: fetchSteam,
  skinport: fetchSkinport,
  buff163: fetchBuff163,
  csfloat: fetchCSFloat,
};

async function refreshPrices() {
  const source = priceSource.value;
  loading.value = true;
  error.value = null;
  try {
    const data = await fetchers[source]();
    saveToCacheAndApply(source, data);
  } catch (err) {
    if (priceSource.value === source) {
      error.value = err instanceof Error ? err.message : 'Unknown error';
    }
  } finally {
    if (priceSource.value === source) loading.value = false;
  }
}

function saveToCacheAndApply(source: PriceSource, data: PriceData) {
  writeCache(cacheKey(source), data);
  // User may have switched source while this one was downloading
  if (priceSource.value === source) applyData(data);
}

function initForSource(source: PriceSource) {
  const cached = readCache<PriceData>(cacheKey(source));
  if (cached && isFresh(cached)) {
    applyData(cached.data);
  } else {
    priceMap.value = {};
    updatedAt.value = null;
  }
  refreshPrices();
}

async function initRates() {
  const cached = readCache<Record<string, number>>(RATES_CACHE_KEY);
  if (cached) rates.value = cached.data;
  if (cached && isFresh(cached)) return;
  try {
    const data = await fetchJson<Record<string, number>>(RATES_URL);
    rates.value = data;
    writeCache(RATES_CACHE_KEY, data);
  } catch {
    // Keep stale rates if any; formatPrice falls back to USD without them
  }
}

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(code: string): Intl.NumberFormat {
  let f = formatters.get(code);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { style: 'currency', currency: code });
    formatters.set(code, f);
  }
  return f;
}

function getPrice(marketHashName: string): number | null {
  return priceMap.value[marketHashName] ?? null;
}

function formatPrice(cents: number | null): string {
  if (cents == null) return '--';
  const rate = rates.value[currency.value];
  if (rate == null) return formatter('USD').format(cents / 100);
  return formatter(currency.value).format((cents / 100) * rate);
}

function getTotalValue(items: readonly InventoryItem[]): number {
  let total = 0;
  for (const item of items) {
    const price = priceMap.value[item.market_hash_name];
    if (price != null) total += price;
  }
  return total;
}

export function usePrices() {
  return {
    priceMap: readonly(priceMap),
    updatedAt: readonly(updatedAt),
    loading: readonly(loading),
    error: readonly(error),
    getPrice,
    formatPrice,
    getTotalValue,
    refreshPrices,
  };
}
