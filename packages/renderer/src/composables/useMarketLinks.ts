import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MARKET_ICONS, LANGUAGES, useSettings, type PriceSource } from '@/composables/useSettings';

export function useMarketLinks() {
  const { t } = useI18n();
  const { language } = useSettings();
  const marketLanguage = computed(
    () => LANGUAGES.find(l => l.value === language.value) ?? LANGUAGES[0],
  );

  function marketLinks(marketHashName: string) {
    const name = encodeURIComponent(marketHashName);
    const { steam, skinport } = marketLanguage.value;
    const links: { source: PriceSource; label: string; url: string }[] = [
      {
        source: 'steam',
        label: t('table.viewOn', { market: 'Steam Market' }),
        url: `https://steamcommunity.com/market/listings/730/${name}?l=${steam}`,
      },
      {
        source: 'skinport',
        label: t('table.viewOn', { market: 'Skinport' }),
        url: `https://skinport.com${skinport}/market?search=${name}`,
      },
      {
        source: 'buff163',
        label: t('table.viewOn', { market: 'Buff163' }),
        url: `https://buff.163.com/market/csgo#tab=selling&page_num=1&search=${name}`,
      },
      {
        source: 'csfloat',
        label: t('table.viewOn', { market: 'CSFloat' }),
        url: `https://csfloat.com/search?market_hash_name=${name}`,
      },
    ];
    return links.map(link => ({ ...link, icon: MARKET_ICONS[link.source] }));
  }

  return { marketLinks };
}
