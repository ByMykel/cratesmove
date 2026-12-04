<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDown } from 'lucide-vue-next';
import { useSettings, LANGUAGES } from '@/composables/useSettings';

defineProps<{ size?: 'xs' | 'sm' }>();

const { t } = useI18n();
const { language } = useSettings();

const active = computed(() => LANGUAGES.find(l => l.value === language.value) ?? LANGUAGES[0]);

const items = computed(() =>
  LANGUAGES.map(l => ({
    label: l.label,
    avatar: { src: l.flag, alt: '' },
    ui: { itemLeadingAvatar: 'bg-transparent' },
    active: language.value === l.value,
    onSelect: () => {
      language.value = l.value;
    },
  })),
);
</script>

<template>
  <UDropdownMenu :items="items" :ui="{ item: 'items-center', content: 'min-w-36' }">
    <UButton
      variant="ghost"
      color="neutral"
      :size="size ?? 'sm'"
      class="gap-1.5 text-(--ui-text-muted) hover:text-(--ui-text)"
      :aria-label="t('header.language')"
    >
      <img :src="active.flag" alt="" class="size-4" />
      <ChevronDown class="h-3.5 w-3.5" />
    </UButton>
  </UDropdownMenu>
</template>
