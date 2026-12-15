import { ref, readonly } from 'vue';
import { getAppVersion, getReadyUpdate, installUpdate, onSteamEvent } from '@app/preload';

const appVersion = ref('');
/** The version downloaded and waiting for a restart. */
const updateVersion = ref<string | null>(null);

let listenersRegistered = false;

function registerListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  getAppVersion().then(version => {
    appVersion.value = version;
  });
  getReadyUpdate().then((version: string | null) => {
    updateVersion.value = version;
  });
  onSteamEvent('app:update-ready', (_event: unknown, version: string | null) => {
    updateVersion.value = version;
  });
}

export function useUpdater() {
  registerListeners();

  return {
    appVersion: readonly(appVersion),
    updateVersion: readonly(updateVersion),
    installUpdate,
  };
}
