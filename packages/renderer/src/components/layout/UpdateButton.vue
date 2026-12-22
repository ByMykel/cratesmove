<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Download } from 'lucide-vue-next';
import { platform } from '@app/preload';
import { useUpdater } from '@/composables/useUpdater';

const { t } = useI18n();
const { updateVersion, installUpdate } = useUpdater();

const label = computed(() =>
  t(platform === 'darwin' ? 'header.downloadUpdate' : 'header.restartToUpdate', {
    version: updateVersion.value,
  }),
);
</script>

<template>
  <UTooltip v-if="updateVersion" :text="label" :delay-duration="0">
    <button
      class="inline-flex h-8 w-10 items-center justify-center text-green-500 hover:bg-(--ui-bg-elevated)"
      :aria-label="label"
      @click="installUpdate()"
    >
      <Download class="h-4 w-4" />
    </button>
  </UTooltip>
</template>
