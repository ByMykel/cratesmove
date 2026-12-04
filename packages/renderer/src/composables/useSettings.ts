import { ref, watch } from 'vue';
import { getProxySettings, setProxySettings } from '@app/preload';
import steamIcon from '@/assets/markets/steam.png';
import skinportIcon from '@/assets/markets/skinport.png';
import buff163Icon from '@/assets/markets/buff163.png';
import csfloatIcon from '@/assets/markets/csfloat.png';

export type PriceSource = 'steam' | 'skinport' | 'buff163' | 'csfloat';
export type ProxyMode = 'none' | 'custom';
export type ProxyType = 'http' | 'socks5';

export const PRICE_PROVIDERS = {
  csgotrader: { name: 'CSGO Trader', url: 'https://csgotrader.app' },
  csfloat: { name: 'CSFloat', url: 'https://csfloat.com' },
} as const;

export const PRICE_SOURCES: {
  value: PriceSource;
  label: string;
  icon: string;
  provider: keyof typeof PRICE_PROVIDERS;
}[] = [
  { value: 'steam', label: 'Steam', icon: steamIcon, provider: 'csgotrader' },
  { value: 'skinport', label: 'Skinport', icon: skinportIcon, provider: 'csgotrader' },
  { value: 'buff163', label: 'Buff163', icon: buff163Icon, provider: 'csgotrader' },
  { value: 'csfloat', label: 'CSFloat', icon: csfloatIcon, provider: 'csfloat' },
];

export const MARKET_ICONS = Object.fromEntries(PRICE_SOURCES.map(s => [s.value, s.icon])) as Record<
  PriceSource,
  string
>;

export const CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'CNY',
  'JPY',
  'KRW',
  'CAD',
  'AUD',
  'NZD',
  'CHF',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'CZK',
  'HUF',
  'RON',
  'BGN',
  'ISK',
  'TRY',
  'UAH',
  'RUB',
  'KZT',
  'GEL',
  'BRL',
  'ARS',
  'CLP',
  'COP',
  'PEN',
  'UYU',
  'MXN',
  'CRC',
  'INR',
  'IDR',
  'MYR',
  'PHP',
  'SGD',
  'THB',
  'VND',
  'HKD',
  'TWD',
  'AED',
  'SAR',
  'QAR',
  'KWD',
  'ILS',
  'ZAR',
] as const;

export type Currency = (typeof CURRENCIES)[number];

export function currencySymbol(code: Currency): string {
  const parts = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: code,
    currencyDisplay: 'narrowSymbol',
  }).formatToParts(0);
  return parts.find(p => p.type === 'currency')?.value ?? code;
}

const STORAGE_KEY = 'app-settings';

interface AppSettings {
  priceSource: PriceSource;
  currency: Currency;
}

const DEFAULTS: AppSettings = { priceSource: 'steam', currency: 'USD' };

function load(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const stored = JSON.parse(raw) as Partial<AppSettings>;
      return {
        priceSource: PRICE_SOURCES.some(s => s.value === stored.priceSource)
          ? stored.priceSource!
          : DEFAULTS.priceSource,
        currency: CURRENCIES.includes(stored.currency as Currency)
          ? stored.currency!
          : DEFAULTS.currency,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULTS };
}

function save(settings: AppSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

const initial = load();
const priceSource = ref<PriceSource>(initial.priceSource);
const currency = ref<Currency>(initial.currency);

watch([priceSource, currency], () => {
  save({ priceSource: priceSource.value, currency: currency.value });
});

const proxyMode = ref<ProxyMode>('none');
const proxyType = ref<ProxyType>('http');
const proxyUrl = ref('');
const proxyLoaded = ref(false);

getProxySettings().then(settings => {
  proxyMode.value = (settings.mode as ProxyMode) || 'none';
  proxyType.value = (settings.type as ProxyType) || 'http';
  proxyUrl.value = settings.url || '';
  proxyLoaded.value = true;
});

function saveProxy() {
  setProxySettings({
    mode: proxyMode.value,
    type: proxyType.value,
    url: proxyUrl.value,
  });
}

export function useSettings() {
  return { priceSource, currency, proxyMode, proxyType, proxyUrl, proxyLoaded, saveProxy };
}
