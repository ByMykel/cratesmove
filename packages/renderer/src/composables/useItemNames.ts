import { ref, shallowRef, readonly, watch } from 'vue';
import { getItemNames } from '@app/preload';
import { useSettings, type Language } from '@/composables/useSettings';

interface Decorations {
  wear: Record<string, string>;
  qualifier: Record<string, string>;
}

const DECORATIONS: Partial<Record<Language, Decorations>> = {
  'zh-CN': {
    wear: {
      'Factory New': '崭新出厂',
      'Minimal Wear': '略有磨损',
      'Field-Tested': '久经沙场',
      'Well-Worn': '破损不堪',
      'Battle-Scarred': '战痕累累',
    },
    qualifier: { 'StatTrak™': 'StatTrak™', Souvenir: '纪念品' },
  },
};

const SKIN_NAME =
  /^(★ )?(?:(StatTrak™|Souvenir) )?(.*?)(?: \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\))?$/;

const names = shallowRef<Record<string, string> | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);

const { language: itemLanguage } = useSettings();

loadNames(itemLanguage.value);

watch(itemLanguage, language => {
  loadNames(language);
});

async function loadNames(language: Language) {
  names.value = null;
  error.value = null;
  loading.value = false;
  if (language === 'en') return;

  loading.value = true;
  try {
    const result = await getItemNames(language);
    if (itemLanguage.value === language) names.value = result;
  } catch (err) {
    if (itemLanguage.value === language) {
      error.value = err instanceof Error ? err.message : 'Unknown error';
    }
  } finally {
    if (itemLanguage.value === language) loading.value = false;
  }
}

function displayName(marketHashName: string): string {
  const decorations = DECORATIONS[itemLanguage.value];
  const map = names.value;
  if (!decorations || !map) return marketHashName;

  const direct = map[marketHashName];
  if (direct) return direct;

  const match = SKIN_NAME.exec(marketHashName);
  if (!match) return marketHashName;
  const [, star = '', qualifier, rest, wear] = match;
  let result = map[star + rest] ?? star + rest;
  if (qualifier) {
    // Chinese puts the qualifier inside the weapon part: "AK-47（StatTrak™） | 翔鹤"
    const q = decorations.qualifier[qualifier];
    const sep = result.indexOf(' | ');
    const head = sep === -1 ? result : result.slice(0, sep);
    const tail = sep === -1 ? '' : result.slice(sep);
    result = head.endsWith('（★）')
      ? `${head.slice(0, -3)}（★ ${q}）${tail}`
      : `${head}（${q}）${tail}`;
  }
  if (wear) result += ` (${decorations.wear[wear]})`;
  return result;
}

export function useItemNames() {
  return {
    loading: readonly(loading),
    error: readonly(error),
    displayName,
  };
}
