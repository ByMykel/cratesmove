import { watch } from 'vue';
import { createI18n } from 'vue-i18n';
import { useSettings } from '@/composables/useSettings';
import en from './locales/en';
import zhCN from './locales/zh-CN';

const { language } = useSettings();

export const i18n = createI18n({
  legacy: false,
  locale: language.value,
  fallbackLocale: 'en',
  messages: { en, 'zh-CN': zhCN },
});

document.documentElement.lang = language.value;

watch(language, value => {
  i18n.global.locale.value = value;
  document.documentElement.lang = value;
});

export const t = i18n.global.t;
