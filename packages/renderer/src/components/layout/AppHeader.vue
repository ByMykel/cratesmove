<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useSteam } from '@/composables/useSteam';
import { useUpdater } from '@/composables/useUpdater';
import { Package, ChevronDown, Download, Loader2 } from 'lucide-vue-next';
import { useTheme } from '@/composables/useTheme';
import {
  useSettings,
  PRICE_SOURCES,
  CURRENCIES,
  currencySymbol,
  PRICE_PROVIDERS,
  LANGUAGES,
} from '@/composables/useSettings';
import ProxyDialog from '@/components/layout/ProxyDialog.vue';

const { t } = useI18n();

const { userInfo, savedAccounts, logout, disconnect, switchAccount, switchingAccount } = useSteam();
const { updateDownloaded, updateVersion, downloadProgress, updateAvailable, installUpdate } =
  useUpdater();
const { preference, resolvedTheme } = useTheme();
const { priceSource, currency, language } = useSettings();
const router = useRouter();

const showProxyDialog = ref(false);

const themeIcon = computed(() =>
  resolvedTheme.value === 'light' ? 'i-lucide-sun' : 'i-lucide-moon',
);

const otherAccounts = computed(() =>
  savedAccounts.value.filter(a => a.steamId !== userInfo.value?.steamId),
);

interface DropdownItem {
  type?: 'label';
  label: string;
  icon?: string;
  avatar?: { src: string; alt: string };
  ui?: Record<string, string>;
  color?: 'error';
  disabled?: boolean;
  active?: boolean;
  children?: DropdownItem[];
  onSelect?: () => void;
}

const iconUi = { itemLeadingIcon: 'size-4', itemLeadingAvatar: 'rounded-lg' };

const isDownloading = computed(
  () => updateAvailable.value && !updateDownloaded.value && downloadProgress.value > 0,
);

const activeSource = computed(
  () => PRICE_SOURCES.find(s => s.value === priceSource.value) ?? PRICE_SOURCES[0],
);

const sourceItems = computed(() => [
  PRICE_SOURCES.map(source => ({
    label: source.label,
    description: t('header.via', { provider: PRICE_PROVIDERS[source.provider].name }),
    avatar: { src: source.icon, alt: '' },
    ui: { itemLeadingAvatar: 'rounded-sm bg-transparent' },
    active: priceSource.value === source.value,
    onSelect: () => {
      priceSource.value = source.value;
    },
  })),
  [
    {
      label: t('header.pricesProvidedBy', { provider: PRICE_PROVIDERS.csgotrader.name }),
      icon: 'i-lucide-external-link',
      ui: { item: 'text-xs text-(--ui-text-dimmed)', itemLeadingIcon: 'size-3.5' },
      onSelect: () => window.open(PRICE_PROVIDERS.csgotrader.url, '_blank'),
    },
  ],
]);

const currencyItems = computed(() =>
  CURRENCIES.map(code => ({
    label: code,
    slot: 'currency' as const,
    symbol: currencySymbol(code),
    active: currency.value === code,
    onSelect: () => {
      currency.value = code;
    },
  })),
);

const dropdownItems = computed(() => {
  const items: DropdownItem[][] = [];

  // Accounts group
  items.push([
    { type: 'label', label: t('header.accounts') },
    ...otherAccounts.value.map(account => ({
      label: account.personaName,
      avatar: account.avatarUrl ? { src: account.avatarUrl, alt: account.personaName } : undefined,
      ui: iconUi,
      onSelect: () => switchAccount(account.steamId),
    })),
    {
      label: t('header.addAccount'),
      icon: 'i-lucide-user-plus',
      ui: iconUi,
      onSelect: async () => {
        await router.push('/login?addAccount=true');
        await disconnect();
      },
    },
  ]);

  // Settings group
  items.push([
    {
      label: t('header.appearance'),
      icon: themeIcon.value,
      ui: { ...iconUi, itemTrailingIcon: 'size-3.5 text-(--ui-text-dimmed)', content: 'min-w-32' },
      children: [
        {
          label: t('header.light'),
          icon: 'i-lucide-sun',
          ui: iconUi,
          active: preference.value === 'light',
          onSelect: () => {
            preference.value = 'light';
          },
        },
        {
          label: t('header.dark'),
          icon: 'i-lucide-moon',
          ui: iconUi,
          active: preference.value === 'dark',
          onSelect: () => {
            preference.value = 'dark';
          },
        },
        {
          label: t('header.system'),
          icon: 'i-lucide-monitor',
          ui: iconUi,
          active: preference.value === 'system',
          onSelect: () => {
            preference.value = 'system';
          },
        },
      ],
    },
    {
      label: t('header.language'),
      icon: 'i-lucide-languages',
      ui: { ...iconUi, itemTrailingIcon: 'size-3.5 text-(--ui-text-dimmed)', content: 'min-w-36' },
      children: LANGUAGES.map(l => ({
        label: l.label,
        avatar: { src: l.flag, alt: '' },
        ui: { itemLeadingAvatar: 'bg-transparent' },
        active: language.value === l.value,
        onSelect: () => {
          language.value = l.value;
        },
      })),
    },
    {
      label: t('header.proxy'),
      icon: 'i-lucide-globe',
      ui: iconUi,
      onSelect: () => {
        showProxyDialog.value = true;
      },
    },
  ]);

  // Sign out group
  items.push([
    {
      label: t('header.signOut'),
      icon: 'i-lucide-log-out',
      color: 'error' as const,
      ui: iconUi,
      onSelect: () => logout(),
    },
  ]);

  return items;
});
</script>

<template>
  <header class="flex h-14 items-center justify-between border-b border-(--ui-border) px-4">
    <div class="flex items-center gap-3">
      <Package class="h-6 w-6 text-(--ui-primary)" />
      <h1 class="text-lg font-semibold">cratesmove</h1>
    </div>

    <div class="flex items-center gap-2">
      <UButton
        v-if="updateDownloaded"
        variant="soft"
        size="xs"
        class="gap-1.5"
        @click="installUpdate()"
      >
        <Download class="h-3.5 w-3.5" />
        {{ t('header.updateTo', { version: updateVersion }) }}
      </UButton>
      <UButton v-else-if="isDownloading" variant="soft" size="xs" class="gap-1.5" disabled>
        <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {{ downloadProgress }}%
      </UButton>

      <template v-if="userInfo">
        <UDropdownMenu :items="sourceItems" :ui="{ item: 'items-center', content: 'min-w-52' }">
          <UButton
            variant="ghost"
            color="neutral"
            size="sm"
            class="gap-2 text-(--ui-text-muted) hover:text-(--ui-text)"
            :aria-label="t('header.priceSource')"
          >
            <img :src="activeSource.icon" alt="" class="size-4 rounded-sm" />
            <span class="text-sm">{{ activeSource.label }}</span>
            <ChevronDown class="h-3.5 w-3.5" />
          </UButton>
        </UDropdownMenu>

        <UDropdownMenu
          :items="currencyItems"
          :ui="{ item: 'items-center', content: 'min-w-28 max-h-80 overflow-y-auto' }"
        >
          <template #currency-trailing="{ item }">
            <span class="ms-auto ps-4 text-xs tabular-nums text-(--ui-text-dimmed)">
              {{ item.symbol }}
            </span>
          </template>
          <UButton
            variant="ghost"
            color="neutral"
            size="sm"
            class="gap-1.5 text-(--ui-text-muted) hover:text-(--ui-text)"
            :aria-label="t('header.currency')"
          >
            <span class="text-sm tabular-nums">{{ currencySymbol(currency) }}</span>
            <span class="text-sm">{{ currency }}</span>
            <ChevronDown class="h-3.5 w-3.5" />
          </UButton>
        </UDropdownMenu>

        <USeparator orientation="vertical" class="mx-1 h-5" />
      </template>

      <UDropdownMenu
        v-if="userInfo"
        :items="dropdownItems"
        :ui="{ item: 'items-center', content: 'min-w-48' }"
      >
        <UButton
          variant="ghost"
          color="neutral"
          size="sm"
          class="gap-2 text-(--ui-text-muted) hover:text-(--ui-text)"
          :disabled="switchingAccount"
        >
          <img
            v-if="userInfo.avatarUrl"
            :src="userInfo.avatarUrl"
            class="h-6 w-6 rounded-lg ring-1 ring-(--ui-border)"
            alt="avatar"
          />
          <span class="text-sm">{{ userInfo.personaName }}</span>
          <ChevronDown class="h-3.5 w-3.5" />
        </UButton>
      </UDropdownMenu>
    </div>

    <ProxyDialog v-model:open="showProxyDialog" />
  </header>
</template>
