<script setup lang="ts">
import { useSteam, friendlyError } from '@/composables/useSteam';
import { computed, watch, onMounted } from 'vue';
import { en, zh_cn } from '@nuxt/ui/locale';
import { useSettings } from '@/composables/useSettings';
import { useRouter } from 'vue-router';
import { onSteamEvent } from '@app/preload';
import TitleBar from '@/components/layout/TitleBar.vue';
import { debugLog } from '@/utils/debugLog';

const { isConnected, switchingAccount, getSavedAccounts } = useSteam();
const toast = useToast();
const { language } = useSettings();
const uiLocale = computed(() => (language.value === 'zh-CN' ? zh_cn : en));
const router = useRouter();

onSteamEvent('steam:error', (_event: unknown, data: { message: string; code?: number }) => {
  debugLog('steam', 'error', data);
  toast.add({ title: friendlyError(data.message, data.code), color: 'error' });
});

// Auth guard
router.beforeEach(to => {
  const addingAccount = to.query.addAccount === 'true';

  if (to.meta.requiresAuth && !isConnected.value) {
    return '/login';
  }
  if (to.path === '/login' && isConnected.value && !addingAccount) {
    return '/inventory';
  }
});

// Redirect on connection state change
watch(isConnected, connected => {
  if (connected) {
    router.push('/inventory');
  } else if (!switchingAccount.value && router.currentRoute.value.path !== '/login') {
    router.push('/login');
  }
});

onMounted(() => {
  getSavedAccounts();
});
</script>

<template>
  <UApp :locale="uiLocale" :toaster="{ position: 'bottom-left' }">
    <div class="flex h-screen flex-col overflow-hidden">
      <TitleBar class="shrink-0" />
      <router-view class="min-h-0 flex-1" />
    </div>
  </UApp>
</template>
