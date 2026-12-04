<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { SortBy } from '@/composables/useItemGroups';
import type { TradeStatus } from '@/types/steam';
import { useItemNames } from '@/composables/useItemNames';
import { statusLabel } from './tradeStatus';

const props = withDefaults(
  defineProps<{
    rarities: { name: string; color: string }[];
    entities: string[];
    statuses?: TradeStatus[];
  }>(),
  { statuses: () => [] },
);

const search = defineModel<string>('search', { required: true });
const rarityFilter = defineModel<string[]>('rarityFilter', { required: true });
const entityFilter = defineModel<string[]>('entityFilter', { required: true });
const statusFilter = defineModel<TradeStatus[]>('statusFilter', { default: () => [] });
const sortBy = defineModel<SortBy>('sortBy', { required: true });

const { t, te } = useI18n();
const { displayName } = useItemNames();

const SORT_VALUES: SortBy[] = ['name', 'price-asc', 'price-desc', 'rarity-asc', 'rarity-desc'];

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter(v => v !== value) : [...list, value];
}

function entityLabel(entity: string): string {
  const key = `filters.entity.${entity}`;
  return te(key) ? t(key) : entity;
}

function withCount(label: string, count: number): string {
  return count > 0 ? `${label} · ${count}` : label;
}

const keepOpen = (e: Event) => e.preventDefault();

const typeItems = computed(() =>
  props.entities.map(entity => ({
    label: entityLabel(entity),
    type: 'checkbox' as const,
    checked: entityFilter.value.includes(entity),
    onSelect: keepOpen,
    onUpdateChecked: () => (entityFilter.value = toggle(entityFilter.value, entity)),
  })),
);

const rarityItems = computed(() =>
  props.rarities.map(rarity => ({
    label: displayName(rarity.name),
    type: 'checkbox' as const,
    slot: 'rarity' as const,
    color: rarity.color,
    checked: rarityFilter.value.includes(rarity.name),
    onSelect: keepOpen,
    onUpdateChecked: () => (rarityFilter.value = toggle(rarityFilter.value, rarity.name)),
  })),
);

const statusItems = computed(() =>
  props.statuses.map(status => ({
    label: statusLabel(status),
    type: 'checkbox' as const,
    checked: statusFilter.value.includes(status),
    onSelect: keepOpen,
    onUpdateChecked: () => (statusFilter.value = toggle(statusFilter.value, status)),
  })),
);

const sortItems = computed(() =>
  SORT_VALUES.map(value => ({
    label: t(`filters.sort.${value}`),
    type: 'checkbox' as const,
    checked: sortBy.value === value,
    onUpdateChecked: () => (sortBy.value = value),
  })),
);
</script>

<template>
  <div class="flex shrink-0 items-center gap-2 border-b border-(--ui-border) px-4 py-2">
    <UInput
      v-model="search"
      icon="i-lucide-search"
      :placeholder="t('common.searchItems')"
      size="sm"
      variant="soft"
      class="min-w-0 flex-1"
      :ui="{ root: 'w-full' }"
    />

    <UDropdownMenu
      v-if="entities.length"
      :items="typeItems"
      :content="{ align: 'end' }"
      :ui="{ item: 'items-center' }"
    >
      <UButton
        :variant="entityFilter.length ? 'soft' : 'ghost'"
        color="neutral"
        size="sm"
        trailing-icon="i-lucide-chevron-down"
        :label="withCount(t('filters.type'), entityFilter.length)"
      />
    </UDropdownMenu>

    <UDropdownMenu
      v-if="rarities.length"
      :items="rarityItems"
      :content="{ align: 'end' }"
      :ui="{ item: 'items-center' }"
    >
      <template #rarity-leading="{ item }">
        <span class="flex size-5 shrink-0 items-center justify-center">
          <span class="size-2.5 rounded-full" :style="{ backgroundColor: item.color }" />
        </span>
      </template>
      <UButton
        :variant="rarityFilter.length ? 'soft' : 'ghost'"
        color="neutral"
        size="sm"
        trailing-icon="i-lucide-chevron-down"
        :label="withCount(t('filters.rarity'), rarityFilter.length)"
      />
    </UDropdownMenu>

    <UDropdownMenu
      v-if="statuses.length"
      :items="statusItems"
      :content="{ align: 'end' }"
      :ui="{ item: 'items-center' }"
    >
      <UButton
        :variant="statusFilter.length ? 'soft' : 'ghost'"
        color="neutral"
        size="sm"
        trailing-icon="i-lucide-chevron-down"
        :label="withCount(t('filters.status'), statusFilter.length)"
      />
    </UDropdownMenu>

    <USeparator orientation="vertical" class="h-5" />

    <UDropdownMenu :items="sortItems" :content="{ align: 'end' }" :ui="{ item: 'items-center' }">
      <UButton
        variant="ghost"
        color="neutral"
        size="sm"
        icon="i-lucide-arrow-down-up"
        :label="t(`filters.sort.${sortBy}`)"
      />
    </UDropdownMenu>
  </div>
</template>
