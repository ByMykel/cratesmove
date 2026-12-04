<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ref, watch } from 'vue';

const { t } = useI18n();

const props = defineProps<{
  open: boolean;
  currentName: string;
}>();

const emits = defineEmits<{
  'update:open': [value: boolean];
  confirm: [name: string];
}>();

const name = ref('');

watch(
  () => props.open,
  isOpen => {
    if (isOpen) name.value = props.currentName;
  },
);

function handleConfirm() {
  if (!name.value.trim()) return;
  emits('confirm', name.value.trim());
  emits('update:open', false);
}
</script>

<template>
  <UModal
    :open="open"
    :title="t('storage.renameTitle')"
    :description="t('storage.renameDescription')"
    @update:open="emits('update:open', $event)"
  >
    <template #body>
      <UInput
        v-model="name"
        :placeholder="t('storage.namePlaceholder')"
        :maxlength="36"
        :ui="{ root: 'w-full' }"
        @keydown.enter="handleConfirm"
      />
    </template>

    <template #footer>
      <div class="flex justify-end gap-2">
        <UButton variant="outline" color="neutral" @click="emits('update:open', false)">
          {{ t('common.cancel') }}
        </UButton>
        <UButton :disabled="!name.trim()" @click="handleConfirm">
          {{ t('common.rename') }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
