import { ref, readonly } from 'vue';
import {
  onSteamEvent,
  steamCredentialLogin,
  steamWebtokenLogin,
  steamSubmitSteamGuard,
  steamLogout,
  steamDisconnect,
  steamGetSavedAccounts,
  steamSwitchAccount,
  steamRemoveAccount,
} from '@app/preload';
import type { AuthState, UserInfo, SavedAccountMeta, GcStatus } from '@/types/steam';
import { useInventoryStore } from '@/composables/useInventoryStore';
import { i18n, t } from '@/i18n';

export function friendlyError(raw: string | null, code?: number): string {
  if (!raw) return '';
  if (/^[A-Za-z]+$/.test(raw) && i18n.global.te(`errors.${raw}`)) return t(`errors.${raw}`);
  if (code !== undefined || /^[A-Z][A-Za-z0-9]*$/.test(raw)) {
    const detail = code !== undefined ? `${raw}, ${t('steamError.code', { code })}` : raw;
    return t('steamError.generic', { detail });
  }
  return raw;
}

const authState = ref<AuthState>('disconnected');
const userInfo = ref<UserInfo | null>(null);
const error = ref<string | null>(null);
const steamGuardType = ref<'email' | 'mobile' | null>(null);
const isConnected = ref(false);
const savedAccounts = ref<SavedAccountMeta[]>([]);
const switchingAccount = ref(false);
const gcStatus = ref<GcStatus>('connecting');

let listenersRegistered = false;

function registerListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  onSteamEvent(
    'steam:auth-state',
    (_event: unknown, data: { state: AuthState; error?: string }) => {
      authState.value = data.state;
      if (data.error) {
        error.value = data.error;
      }
      if (data.state === 'connected') {
        isConnected.value = true;
        error.value = null;
        switchingAccount.value = false;
      } else if (data.state === 'error') {
        isConnected.value = false;

        switchingAccount.value = false;
      } else if (data.state === 'disconnected') {
        isConnected.value = false;

        // Don't reset switchingAccount on disconnect — it's expected during a switch
      }
    },
  );

  onSteamEvent(
    'steam:steam-guard-required',
    (_event: unknown, data: { type: 'email' | 'mobile' }) => {
      steamGuardType.value = data.type;
      authState.value = 'waiting-for-steam-guard';
    },
  );

  onSteamEvent('steam:gc-status', (_event: unknown, status: GcStatus) => {
    gcStatus.value = status;
  });

  onSteamEvent('steam:user-info', (_event: unknown, data: UserInfo) => {
    userInfo.value = data;
  });

  onSteamEvent('steam:error', (_event: unknown, data: { message: string }) => {
    error.value = data.message;
    if (switchingAccount.value) {
      switchingAccount.value = false;
    }
  });

  onSteamEvent('steam:saved-accounts-updated', (_event: unknown, data: SavedAccountMeta[]) => {
    savedAccounts.value = data;
  });
}

export function useSteam() {
  registerListeners();

  async function credentialLogin(username: string, password: string) {
    authState.value = 'connecting';
    error.value = null;
    try {
      await steamCredentialLogin({ username, password });
    } catch (err: unknown) {
      error.value = err instanceof Error ? err.message : String(err);
      authState.value = 'error';
    }
  }

  async function webtokenLogin(tokenJson: string) {
    authState.value = 'connecting';
    error.value = null;
    try {
      await steamWebtokenLogin({ tokenJson });
    } catch (err: unknown) {
      error.value = err instanceof Error ? err.message : String(err);
      authState.value = 'error';
    }
  }

  async function submitSteamGuard(code: string) {
    await steamSubmitSteamGuard(code);
  }

  async function logout() {
    await steamLogout();
    useInventoryStore().reset();
    isConnected.value = false;
    userInfo.value = null;
    authState.value = 'disconnected';
    error.value = null;
  }

  async function disconnect() {
    await steamDisconnect();
    useInventoryStore().reset();
    isConnected.value = false;
    userInfo.value = null;
    authState.value = 'disconnected';
  }

  async function getSavedAccounts() {
    savedAccounts.value = await steamGetSavedAccounts();
  }

  async function switchAccount(steamId: string) {
    switchingAccount.value = true;
    gcStatus.value = 'connecting';
    error.value = null;
    useInventoryStore().reset();
    try {
      await steamSwitchAccount(steamId);
    } catch (err: unknown) {
      error.value = err instanceof Error ? err.message : String(err);
      switchingAccount.value = false;
    }
  }

  async function removeAccount(steamId: string) {
    await steamRemoveAccount(steamId);
  }

  return {
    authState: readonly(authState),
    userInfo: readonly(userInfo),
    error: readonly(error),
    steamGuardType: readonly(steamGuardType),
    isConnected: readonly(isConnected),
    savedAccounts: readonly(savedAccounts),
    switchingAccount: readonly(switchingAccount),
    gcStatus: readonly(gcStatus),
    credentialLogin,
    webtokenLogin,
    submitSteamGuard,
    logout,
    disconnect,
    getSavedAccounts,
    switchAccount,
    removeAccount,
  };
}
