<script setup lang="ts">
import { computed } from 'vue';
import type { SortBy } from '@/composables/useItemGroups';
import type { TradeStatus } from '@/types/steam';
import { statusLabel } from './tradeStatus';
import { useI18n } from 'vue-i18n';
import { useItemNames } from '@/composables/useItemNames';
import { X } from 'lucide-vue-next';

interface RarityOption {
  name: string;
  color: string;
}

const { t, te } = useI18n();
const { displayName } = useItemNames();

function entityLabel(entity: string): string {
  const key = `filters.entity.${entity}`;
  return te(key) ? t(key) : entity.charAt(0).toUpperCase() + entity.slice(1);
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    rarities: RarityOption[];
    entities: string[];
    statuses?: TradeStatus[];
    rarityFilter: string[];
    entityFilter: string[];
    statusFilter?: TradeStatus[];
    sortBy: SortBy;
  }>(),
  {
    statuses: () => [],
    statusFilter: () => [],
  },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  'update:rarityFilter': [value: string[]];
  'update:entityFilter': [value: string[]];
  'update:statusFilter': [value: TradeStatus[]];
  'update:sortBy': [value: SortBy];
}>();

const SORT_VALUES: SortBy[] = ['name', 'price-asc', 'price-desc', 'rarity-asc', 'rarity-desc'];

const sortOptions = computed(() =>
  SORT_VALUES.map(value => ({ value, label: t(`filters.sort.${value}`) })),
);

function toggle(current: string[], value: string): string[] {
  const idx = current.indexOf(value);
  if (idx >= 0) return current.filter(v => v !== value);
  return [...current, value];
}

function clearAll() {
  emit('update:rarityFilter', []);
  emit('update:entityFilter', []);
  emit('update:statusFilter', []);
  emit('update:sortBy', 'name');
}

const hasActiveFilters = computed(
  () =>
    props.rarityFilter.length > 0 ||
    props.entityFilter.length > 0 ||
    props.statusFilter.length > 0 ||
    props.sortBy !== 'name',
);
</script>

<template>
  <USlideover
    :open="props.open"
    side="right"
    :title="t('common.filterSort')"
    :description="t('filters.description')"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="flex flex-col divide-y divide-(--ui-border)">
        <!-- Sort -->
        <div class="pb-5">
          <div
            class="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-(--ui-text-muted)"
          >
            {{ t('filters.sortBy') }}
          </div>
          <div class="flex flex-col gap-1">
            <button
              v-for="option in sortOptions"
              :key="option.value"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors"
              :class="
                props.sortBy === option.value
                  ? 'bg-(--ui-primary)/10 text-(--ui-primary)'
                  : 'hover:bg-(--ui-bg-elevated) text-(--ui-text-muted)'
              "
              @click="emit('update:sortBy', option.value)"
            >
              <div
                class="h-2 w-2 shrink-0 rounded-full border transition-colors"
                :class="
                  props.sortBy === option.value
                    ? 'border-(--ui-primary) bg-(--ui-primary)'
                    : 'border-(--ui-border)'
                "
              />
              {{ option.label }}
            </button>
          </div>
        </div>

        <!-- Trade status filter -->
        <div v-if="props.statuses.length > 0" class="py-5">
          <div
            class="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-(--ui-text-muted)"
          >
            {{ t('filters.status') }}
          </div>
          <div class="flex flex-col gap-1">
            <button
              v-for="status in props.statuses"
              :key="status"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors"
              :class="
                props.statusFilter.includes(status)
                  ? 'bg-(--ui-bg-elevated)'
                  : 'hover:bg-(--ui-bg-elevated)/50 text-(--ui-text-muted)'
              "
              @click="
                emit('update:statusFilter', toggle(props.statusFilter, status) as TradeStatus[])
              "
            >
              <UCheckbox
                :model-value="props.statusFilter.includes(status)"
                size="sm"
                tabindex="-1"
                @click.prevent
              />
              {{ statusLabel(status) }}
            </button>
          </div>
        </div>

        <!-- Entity/type filter -->
        <div v-if="props.entities.length > 0" class="py-5">
          <div
            class="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-(--ui-text-muted)"
          >
            {{ t('filters.type') }}
          </div>
          <div class="flex flex-col gap-1">
            <button
              v-for="entity in props.entities"
              :key="entity"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors"
              :class="
                props.entityFilter.includes(entity)
                  ? 'bg-(--ui-bg-elevated)'
                  : 'hover:bg-(--ui-bg-elevated)/50 text-(--ui-text-muted)'
              "
              @click="emit('update:entityFilter', toggle(props.entityFilter, entity))"
            >
              <UCheckbox
                :model-value="props.entityFilter.includes(entity)"
                size="sm"
                tabindex="-1"
                @click.prevent
              />
              {{ entityLabel(entity) }}
            </button>
          </div>
        </div>

        <!-- Rarity filter -->
        <div v-if="props.rarities.length > 0" class="pt-5">
          <div
            class="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-(--ui-text-muted)"
          >
            {{ t('filters.rarity') }}
          </div>
          <div class="flex flex-col gap-1">
            <button
              v-for="rarity in props.rarities"
              :key="rarity.name"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors"
              :class="
                props.rarityFilter.includes(rarity.name)
                  ? 'bg-(--ui-bg-elevated)'
                  : 'hover:bg-(--ui-bg-elevated)/50 text-(--ui-text-muted)'
              "
              @click="emit('update:rarityFilter', toggle(props.rarityFilter, rarity.name))"
            >
              <UCheckbox
                :model-value="props.rarityFilter.includes(rarity.name)"
                size="sm"
                tabindex="-1"
                @click.prevent
              />
              <div
                class="h-2.5 w-2.5 shrink-0 rounded-full"
                :style="{ backgroundColor: rarity.color }"
              />
              {{ displayName(rarity.name) }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <template v-if="hasActiveFilters" #footer>
      <UButton variant="ghost" color="neutral" block @click="clearAll">
        <X class="h-3.5 w-3.5" />
        {{ t('filters.clearAll') }}
      </UButton>
    </template>
  </USlideover>
</template>
