<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Download } from 'lucide-vue-next';
import { useUpdater } from '@/composables/useUpdater';

const { t } = useI18n();
const { updateVersion, installUpdate } = useUpdater();
</script>

<template>
  <UTooltip
    v-if="updateVersion"
    :text="t('header.restartToUpdate', { version: updateVersion })"
    :delay-duration="0"
  >
    <button
      class="inline-flex h-8 w-10 items-center justify-center text-green-500 hover:bg-(--ui-bg-elevated)"
      :aria-label="t('header.restartToUpdate', { version: updateVersion })"
      @click="installUpdate()"
    >
      <Download class="h-4 w-4" />
    </button>
  </UTooltip>
</template>
