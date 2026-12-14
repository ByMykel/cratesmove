<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { onMounted, onUnmounted, ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useVirtualizer } from '@tanstack/vue-virtual';
import AppLayout from '@/components/layout/AppLayout.vue';
import ItemTable from '@/components/inventory/ItemTable.vue';
import StorageUnitCard from '@/components/inventory/StorageUnitCard.vue';
import BulkActions from '@/components/inventory/BulkActions.vue';
import OperationProgress from '@/components/inventory/OperationProgress.vue';
import RenameDialog from '@/components/storage/RenameDialog.vue';

import { useInventoryStore } from '@/composables/useInventoryStore';
import { useSelection } from '@/composables/useSelection';
import { usePrices } from '@/composables/usePrices';
import { useSteam } from '@/composables/useSteam';
import { rarityRank, type SortBy } from '@/composables/useItemGroups';
import type { InventoryItem, TradeStatus } from '@/types/steam';
import FilterToolbar from '@/components/inventory/FilterToolbar.vue';
import {
  Loader2,
  RefreshCw,
  Archive,
  Bug,
  CloudOff,
  PackageOpen,
  ChevronRight,
  Pencil,
} from 'lucide-vue-next';
import { useDebugMode } from '@/composables/useDebugMode';

const { t } = useI18n();

const route = useRoute();
const router = useRouter();
const store = useInventoryStore();
const { switchingAccount, gcStatus } = useSteam();
const {
  selectedIds,
  selectionCount,
  toggle: toggleSelection,
  toggleBatch,
  clear: clearSelection,
} = useSelection();
const { getPrice, formatPrice } = usePrices();
const { debugEnabled, toggleDebug } = useDebugMode();
const toast = useToast();

const search = ref('');
const rarityFilter = ref<string[]>([]);
const entityFilter = ref<string[]>([]);
const statusFilter = ref<TradeStatus[]>([]);
const sortBy = ref<SortBy>('name');

// Only the actionable, non-default states are worth filtering on.
// 'tradable' is the default (attr 312 absent) and would just mean "everything
// else" — including non-marketable collectibles — so it's not offered.
const STATUS_ORDER: TradeStatus[] = ['market_listed', 'trade_protected'];
const sidebarOpen = ref(false);

const storageId = computed(() => (route.params.storageId as string | undefined) || null);
const currentUnit = computed(() =>
  storageId.value ? store.storageUnits.value.get(storageId.value) : undefined,
);
const unitName = computed(() => currentUnit.value?.custom_name || t('common.storageUnit'));
const otherStorageUnits = computed(() =>
  store.storageUnitList.value.filter(u => u.id !== storageId.value),
);
const items = computed(() =>
  storageId.value ? store.getStorageContents(storageId.value) : store.inventoryItems.value,
);

const storageLoading = ref(false);
const showRenameDialog = ref(false);
const showMoveDialog = ref(false);

const GC_SLOW_MS = 20_000;
const gcSlow = ref(false);
let gcSlowTimer: ReturnType<typeof setTimeout> | null = null;

watch(
  gcStatus,
  status => {
    if (gcSlowTimer) clearTimeout(gcSlowTimer);
    gcSlowTimer = null;
    gcSlow.value = false;
    if (status === 'connecting') {
      gcSlowTimer = setTimeout(() => (gcSlow.value = true), GC_SLOW_MS);
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  if (gcSlowTimer) clearTimeout(gcSlowTimer);
});

const emptyState = computed(() => {
  if (storageId.value) {
    return storageLoading.value && items.value.length === 0 ? 'loading' : null;
  }
  if (store.inventoryItems.value.length > 0) return null;
  if (store.loading.value) return 'loading';
  if (gcStatus.value === 'connected') return 'empty';
  if (gcSlow.value) return 'unavailable';
  return 'connecting';
});

function matchesOtherFilters(item: InventoryItem, skip: 'rarity' | 'entity' | 'status') {
  if (skip !== 'rarity' && rarityFilter.value.length > 0) {
    if (!item.rarity?.name || !rarityFilter.value.includes(item.rarity.name)) return false;
  }
  if (skip !== 'entity' && entityFilter.value.length > 0) {
    if (!item.entity || !entityFilter.value.includes(item.entity)) return false;
  }
  if (skip !== 'status' && statusFilter.value.length > 0) {
    if (!statusFilter.value.includes(item.status ?? 'tradable')) return false;
  }
  return true;
}

const availableRarities = computed(() => {
  const all = new Map<string, NonNullable<InventoryItem['rarity']>>();
  const visible = new Set<string>(rarityFilter.value);
  for (const item of items.value) {
    if (!item.rarity?.name) continue;
    all.set(item.rarity.name, item.rarity);
    if (matchesOtherFilters(item, 'rarity')) visible.add(item.rarity.name);
  }
  return [...visible]
    .map(name => all.get(name))
    .filter(rarity => rarity != null)
    .sort((a, b) => rarityRank(a) - rarityRank(b) || a.name.localeCompare(b.name))
    .map(rarity => ({ name: rarity.name, color: rarity.color }));
});

const availableEntities = computed(() => {
  const set = new Set<string>(entityFilter.value);
  for (const item of items.value) {
    if (item.entity && matchesOtherFilters(item, 'entity')) set.add(item.entity);
  }
  return [...set].sort();
});

const availableStatuses = computed(() => {
  const set = new Set<TradeStatus>(statusFilter.value);
  for (const item of items.value) {
    if (matchesOtherFilters(item, 'status')) set.add(item.status ?? 'tradable');
  }
  return STATUS_ORDER.filter(s => set.has(s));
});

// Pre-compute all values in a single pass instead of per-unit iterations
const valueIndex = computed(() => {
  let invTotal = 0;
  let allTotal = 0;
  const byStorage = new Map<string, number>();

  for (const item of store.allItems.value) {
    const p = getPrice(item.market_hash_name);
    if (p == null) continue;
    allTotal += p;
    if (item.location.type === 'inventory') {
      invTotal += p;
    } else {
      const sid = item.location.storageId;
      byStorage.set(sid, (byStorage.get(sid) ?? 0) + p);
    }
  }

  return { invTotal, allTotal, byStorage };
});

const inventoryValue = computed(() => valueIndex.value.invTotal);
const totalAccountValue = computed(() => valueIndex.value.allTotal);

function storageValue(unitId: string): number {
  return valueIndex.value.byStorage.get(unitId) ?? 0;
}

const inspectedIds = new Set<string>();
let inspectRun = 0;

async function inspectAllUnits() {
  const run = inspectRun;
  const units = store.storageUnitList.value.filter(u => !inspectedIds.has(u.id));
  for (const unit of units) {
    if (run !== inspectRun) return;
    inspectedIds.add(unit.id);
    try {
      await store.inspectStorage(unit.id);
    } catch {
      // Individual failure shouldn't block other units
    }
    // Throttle GC calls to avoid flooding
    await new Promise(r => setTimeout(r, 200));
  }
}

onMounted(async () => {
  await store.refreshAll();
});

// Inspect storage units whenever they become available.
// Handles the case where the GC connects after the page mounts.
watch(store.storageUnitList, () => inspectAllUnits());

watch([search, rarityFilter, entityFilter, statusFilter, sortBy], () => clearSelection());

watch(
  storageId,
  async id => {
    clearSelection();
    search.value = '';
    rarityFilter.value = [];
    entityFilter.value = [];
    statusFilter.value = [];
    if (!id) return;
    storageLoading.value = true;
    try {
      await Promise.all([store.inspectStorage(id), store.fetchStorageUnits()]);
    } finally {
      if (storageId.value === id) storageLoading.value = false;
    }
  },
  { immediate: true },
);

// Clear component-local state when switching accounts so stale IDs
// don't prevent re-inspection or leave phantom selections.
watch(switchingAccount, switching => {
  if (switching) {
    inspectRun++;
    inspectedIds.clear();
    clearSelection();
    if (storageId.value) router.replace('/inventory');
  }
});

async function handleDeposit(targetStorageId: string) {
  const itemIds = [...selectedIds.value];
  clearSelection();
  await store.depositToStorage(targetStorageId, itemIds);
  await store.inspectStorage(targetStorageId);
  await store.refreshAll();
}

async function refreshStorage(id: string) {
  await Promise.all([store.inspectStorage(id), store.fetchInventory(), store.fetchStorageUnits()]);
}

function refresh() {
  if (storageId.value) refreshStorage(storageId.value);
  else store.refreshAll();
}

async function handleRetrieve() {
  const id = storageId.value;
  if (!id) return;
  const itemIds = [...selectedIds.value];
  clearSelection();
  await store.retrieveFromStorage(id, itemIds);
  await refreshStorage(id);
}

async function handleMoveToStorage(targetStorageId: string) {
  const id = storageId.value;
  if (!id) return;
  showMoveDialog.value = false;
  const itemIds = [...selectedIds.value];
  clearSelection();
  await store.moveToStorage(id, targetStorageId, itemIds);
  await Promise.all([
    store.inspectStorage(id),
    store.inspectStorage(targetStorageId),
    store.refreshAll(),
  ]);
}

async function handleRename(name: string) {
  const id = storageId.value;
  if (!id) return;
  try {
    await store.renameStorage(id, name);
  } catch {
    toast.add({
      title: t('storage.renameFailed'),
      description: t('storage.renameNoResponse'),
      color: 'error',
    });
    return;
  }
  await store.fetchStorageUnits();
  toast.add({ title: t('storage.renamed', { name }), color: 'neutral' });
}

function openStorage(id: string) {
  router.push(id === storageId.value ? '/inventory' : `/inventory/${id}`);
}

// Virtualize the storage units sidebar
const UNIT_HEIGHT = 40;
const sidebarScrollEl = ref<HTMLElement | null>(null);
const slideoverScrollEl = ref<HTMLElement | null>(null);

const sidebarVirtualizer = useVirtualizer({
  get count() {
    return store.storageUnitList.value.length;
  },
  getScrollElement: () => sidebarScrollEl.value,
  estimateSize: () => UNIT_HEIGHT,
  overscan: 10,
});

const slideoverVirtualizer = useVirtualizer({
  get count() {
    return store.storageUnitList.value.length;
  },
  getScrollElement: () => slideoverScrollEl.value,
  estimateSize: () => UNIT_HEIGHT,
  overscan: 10,
});
</script>

<template>
  <AppLayout>
    <div class="flex flex-1 flex-col overflow-hidden">
      <div
        class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-(--ui-border) px-4"
      >
        <h2 v-if="storageId" class="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
          <button
            class="shrink-0 font-medium text-(--ui-text-muted) transition-colors hover:text-(--ui-text)"
            @click="router.push('/inventory')"
          >
            {{ t('inventory.title') }}
          </button>
          <ChevronRight class="h-3.5 w-3.5 shrink-0 text-(--ui-text-dimmed)" />
          <span class="truncate">{{ unitName }}</span>
          <span class="shrink-0 text-(--ui-text-muted)">({{ items.length }})</span>
          <span
            v-if="storageValue(storageId) > 0"
            class="ml-1 shrink-0 text-xs font-normal text-(--ui-text-muted)"
          >
            {{ formatPrice(storageValue(storageId)) }}
          </span>
        </h2>
        <h2 v-else class="text-sm font-semibold">
          {{ t('inventory.title') }}
          <span class="text-(--ui-text-muted)">({{ store.inventoryItems.value.length }})</span>
          <span
            v-if="totalAccountValue > 0"
            class="ml-2 text-xs font-normal text-(--ui-text-muted)"
          >
            {{ formatPrice(inventoryValue > 0 ? inventoryValue : totalAccountValue) }}
          </span>
          <span
            v-if="totalAccountValue > inventoryValue && inventoryValue > 0"
            class="ml-1 text-xs font-normal text-(--ui-text-muted)"
          >
            ({{ t('inventory.total', { value: formatPrice(totalAccountValue) }) }})
          </span>
        </h2>
        <div class="flex shrink-0 items-center gap-2">
          <UButton
            v-if="storageId"
            variant="ghost"
            color="neutral"
            size="sm"
            class="gap-1.5"
            @click="showRenameDialog = true"
          >
            <Pencil class="h-3.5 w-3.5" />
            {{ t('common.rename') }}
          </UButton>
          <UButton
            variant="ghost"
            color="neutral"
            size="sm"
            class="gap-1.5"
            :disabled="store.loading.value || storageLoading"
            @click="refresh"
          >
            <Loader2
              v-if="store.loading.value || storageLoading"
              class="h-3.5 w-3.5 animate-spin"
            />
            <RefreshCw v-else class="h-3.5 w-3.5" />
            {{ t('inventory.refresh') }}
          </UButton>
          <UButton
            variant="ghost"
            color="neutral"
            size="sm"
            class="gap-1.5 lg:hidden"
            @click="sidebarOpen = true"
          >
            <Archive class="h-3.5 w-3.5" />
            {{ t('common.storageUnits') }}
          </UButton>
        </div>
      </div>

      <div
        v-if="debugEnabled"
        class="flex shrink-0 items-center gap-2 border-b border-(--ui-border) bg-amber-500/10 px-4 py-1.5 text-xs text-amber-400"
      >
        <Bug class="h-3.5 w-3.5" />
        <span>{{ t('common.debugEnabled') }}</span>
        <button class="ml-auto underline hover:no-underline" @click="toggleDebug">
          {{ t('common.disable') }}
        </button>
      </div>

      <div v-if="emptyState === 'loading'" class="flex flex-1 items-center justify-center">
        <Loader2 class="h-8 w-8 animate-spin text-(--ui-text-muted)" />
      </div>

      <div
        v-else-if="emptyState"
        class="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center"
      >
        <Loader2
          v-if="emptyState === 'connecting'"
          class="h-6 w-6 animate-spin text-(--ui-text-muted)"
        />
        <CloudOff v-else-if="emptyState === 'unavailable'" class="h-6 w-6 text-(--ui-text-muted)" />
        <PackageOpen v-else class="h-6 w-6 text-(--ui-text-muted)" />

        <div class="flex max-w-sm flex-col gap-1">
          <p class="text-sm font-medium">
            {{
              emptyState === 'connecting'
                ? t('inventory.connecting')
                : emptyState === 'unavailable'
                  ? t('inventory.unavailable')
                  : t('inventory.empty')
            }}
          </p>
          <p class="text-xs text-(--ui-text-muted)">
            {{
              emptyState === 'connecting'
                ? t('inventory.connectingHint')
                : emptyState === 'unavailable'
                  ? t('inventory.unavailableHint')
                  : t('inventory.emptyHint')
            }}
          </p>
        </div>
      </div>

      <template v-else>
        <FilterToolbar
          v-model:search="search"
          v-model:rarity-filter="rarityFilter"
          v-model:entity-filter="entityFilter"
          v-model:status-filter="statusFilter"
          v-model:sort-by="sortBy"
          :rarities="availableRarities"
          :entities="availableEntities"
          :statuses="availableStatuses"
        />
        <ItemTable
          :key="storageId ?? 'inventory'"
          :items="items"
          :selected-ids="selectedIds"
          :disabled="store.operationInProgress.value"
          :search="search"
          :rarity-filter="rarityFilter"
          :entity-filter="entityFilter"
          :status-filter="statusFilter"
          :sort-by="sortBy"
          @toggle-item="toggleSelection"
          @toggle-group="toggleBatch"
          @toggle-all="toggleBatch"
        />
      </template>

      <div
        v-if="storageId && selectionCount > 0"
        class="sticky bottom-0 flex items-center justify-between border-t border-(--ui-border) bg-(--ui-bg) px-4 py-3"
      >
        <span class="text-sm font-medium">{{ t('common.itemsSelected', selectionCount) }}</span>
        <div class="flex items-center gap-2">
          <UButton variant="outline" color="neutral" @click="showMoveDialog = true">
            {{ t('storage.moveToAnother') }}
          </UButton>
          <UButton @click="handleRetrieve">{{ t('storage.moveToInventory') }}</UButton>
        </div>
      </div>

      <BulkActions
        v-else-if="!storageId"
        :selection-count="selectionCount"
        :storage-units="store.storageUnitList.value"
        @deposit="handleDeposit"
        @clear="clearSelection"
      />
    </div>

    <div class="hidden lg:flex w-96 flex-col border-l border-(--ui-border)">
      <div class="flex h-10 items-center justify-between border-b border-(--ui-border) px-4">
        <h2 class="flex items-center gap-2 text-sm font-semibold">
          <Archive class="h-4 w-4" />
          {{ t('common.storageUnits') }}
        </h2>
      </div>

      <div ref="sidebarScrollEl" class="flex-1 overflow-y-auto">
        <div
          v-if="store.storageUnitList.value.length > 0"
          class="relative"
          :style="{ height: `${sidebarVirtualizer.getTotalSize() + 8}px` }"
        >
          <StorageUnitCard
            v-for="vRow in sidebarVirtualizer.getVirtualItems()"
            :key="store.storageUnitList.value[vRow.index].id"
            :unit="store.storageUnitList.value[vRow.index]"
            :active="store.storageUnitList.value[vRow.index].id === storageId"
            :price="
              storageValue(store.storageUnitList.value[vRow.index].id) > 0
                ? formatPrice(storageValue(store.storageUnitList.value[vRow.index].id))
                : undefined
            "
            class="absolute left-1 right-1"
            :style="{ top: `${vRow.start + 4}px`, height: `${vRow.size}px` }"
            @click="openStorage(store.storageUnitList.value[vRow.index].id)"
          />
        </div>
      </div>
    </div>

    <USlideover
      v-model:open="sidebarOpen"
      side="right"
      :title="t('common.storageUnits')"
      :description="t('inventory.browseStorage')"
    >
      <template #body>
        <div
          v-if="store.storageUnitList.value.length > 0"
          ref="slideoverScrollEl"
          class="relative h-full overflow-y-auto"
          :style="{ height: `${slideoverVirtualizer.getTotalSize()}px` }"
        >
          <StorageUnitCard
            v-for="vRow in slideoverVirtualizer.getVirtualItems()"
            :key="store.storageUnitList.value[vRow.index].id"
            :unit="store.storageUnitList.value[vRow.index]"
            :active="store.storageUnitList.value[vRow.index].id === storageId"
            :price="
              storageValue(store.storageUnitList.value[vRow.index].id) > 0
                ? formatPrice(storageValue(store.storageUnitList.value[vRow.index].id))
                : undefined
            "
            class="absolute left-0 right-0"
            :style="{ top: `${vRow.start}px`, height: `${vRow.size}px` }"
            @click="
              openStorage(store.storageUnitList.value[vRow.index].id);
              sidebarOpen = false;
            "
          />
        </div>
      </template>
    </USlideover>

    <UModal
      v-model:open="showMoveDialog"
      :title="t('inventory.moveToStorage')"
      :description="t('storage.moveDescription', selectionCount)"
    >
      <template #body>
        <div v-if="otherStorageUnits.length > 0" class="flex flex-col gap-1">
          <button
            v-for="unit in otherStorageUnits"
            :key="unit.id"
            class="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors hover:bg-(--ui-bg-elevated)"
            @click="handleMoveToStorage(unit.id)"
          >
            <Archive class="h-4 w-4 shrink-0 text-(--ui-text-muted)" />
            <span class="flex-1 truncate text-left">
              {{ unit.custom_name || t('common.storageUnit') }}
            </span>
            <span class="text-xs text-(--ui-text-muted)">{{ unit.item_count }}/1000</span>
          </button>
        </div>
      </template>
    </UModal>

    <RenameDialog
      :open="showRenameDialog"
      :current-name="currentUnit?.custom_name ?? ''"
      @update:open="showRenameDialog = $event"
      @confirm="handleRename"
    />

    <OperationProgress
      :progress="store.operationProgress.value"
      :in-progress="store.operationInProgress.value"
    />
  </AppLayout>
</template>
