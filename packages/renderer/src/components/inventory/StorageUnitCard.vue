<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { StorageUnit } from '@/types/steam';
import { Archive } from 'lucide-vue-next';

const { t } = useI18n();

defineProps<{
  unit: StorageUnit;
  price?: string;
  active?: boolean;
}>();

defineEmits<{
  click: [];
}>();
</script>

<template>
  <UTooltip :text="unit.custom_name || t('common.storageUnit')" :delay-duration="300">
    <div
      :class="[
        'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 transition-colors',
        active
          ? 'bg-(--ui-bg-elevated) ring-1 ring-(--ui-border-accented)'
          : 'hover:bg-(--ui-bg-elevated)',
        unit.item_count === 0 && !active && 'opacity-50',
      ]"
      @click="$emit('click')"
    >
      <Archive
        class="h-4 w-4 shrink-0"
        :class="active ? 'text-(--ui-text)' : 'text-(--ui-text-muted)'"
      />
      <div class="flex-1 truncate">
        <p class="truncate text-sm font-medium">
          {{ unit.custom_name || t('common.storageUnit') }}
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <span v-if="price" class="text-xs tabular-nums text-(--ui-text-muted)">{{ price }}</span>
        <UBadge variant="subtle" color="neutral"> {{ unit.item_count }}/1000 </UBadge>
      </div>
    </div>
  </UTooltip>
</template>
