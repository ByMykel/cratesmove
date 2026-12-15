import { sha256sum } from './nodeCrypto.js';
import { versions } from './versions.js';
import { ipcRenderer } from 'electron';

function send(channel: string, message: string) {
  return ipcRenderer.invoke(channel, message);
}

// Steam Auth
function steamCredentialLogin(creds: { username: string; password: string }) {
  return ipcRenderer.invoke('steam:credential-login', creds);
}

function steamWebtokenLogin(args: { tokenJson: string }) {
  return ipcRenderer.invoke('steam:webtoken-login', args);
}

function steamSubmitSteamGuard(code: string) {
  return ipcRenderer.invoke('steam:submit-steam-guard', code);
}

function steamLogout() {
  return ipcRenderer.invoke('steam:logout');
}

function steamDisconnect() {
  return ipcRenderer.invoke('steam:disconnect');
}

function steamTrySavedSession(): Promise<boolean> {
  return ipcRenderer.invoke('steam:try-saved-session');
}

// Steam Inventory
function steamSetLanguage(language: string): Promise<void> {
  return ipcRenderer.invoke('steam:set-language', language);
}

function steamGetInventory() {
  return ipcRenderer.invoke('steam:get-inventory');
}

function steamGetStorageUnits() {
  return ipcRenderer.invoke('steam:get-storage-units');
}

function steamInspectStorage(id: string) {
  return ipcRenderer.invoke('steam:inspect-storage', id);
}

function steamDepositToStorage(args: { storageId: string; itemIds: string[] }) {
  return ipcRenderer.invoke('steam:deposit-to-storage', args);
}

function steamRetrieveFromStorage(args: { storageId: string; itemIds: string[] }) {
  return ipcRenderer.invoke('steam:retrieve-from-storage', args);
}

function steamMoveToStorage(args: {
  fromStorageId: string;
  toStorageId: string;
  itemIds: string[];
}) {
  return ipcRenderer.invoke('steam:move-to-storage', args);
}

function steamRenameStorage(args: { storageId: string; name: string }) {
  return ipcRenderer.invoke('steam:rename-storage', args);
}

function steamCancelOperation() {
  return ipcRenderer.invoke('steam:cancel-operation');
}

// App / Updates
function getAppVersion(): Promise<string> {
  return ipcRenderer.invoke('app:get-version');
}

function getReadyUpdate(): Promise<string | null> {
  return ipcRenderer.invoke('app:get-ready-update');
}

function installUpdate() {
  return ipcRenderer.invoke('app:install-update');
}

// Multi-account
function steamGetSavedAccounts() {
  return ipcRenderer.invoke('steam:get-saved-accounts');
}

function steamSwitchAccount(steamId: string) {
  return ipcRenderer.invoke('steam:switch-account', steamId);
}

function steamRemoveAccount(steamId: string) {
  return ipcRenderer.invoke('steam:remove-account', steamId);
}

// Proxy settings
function getProxySettings(): Promise<{ mode: string; type: string; url: string }> {
  return ipcRenderer.invoke('app:get-proxy');
}

function setProxySettings(settings: { mode: string; type: string; url: string }): Promise<void> {
  return ipcRenderer.invoke('app:set-proxy', settings);
}

// Fetch proxy (bypasses CORS via main process)
function fetchUrl(url: string): Promise<string> {
  return ipcRenderer.invoke('app:fetch-url', url);
}

// Platform
const platform = process.platform;

// Window Controls
function windowMinimize() {
  return ipcRenderer.invoke('window:minimize');
}

function windowMaximize() {
  return ipcRenderer.invoke('window:maximize');
}

function windowClose() {
  return ipcRenderer.invoke('window:close');
}

// Steam Event Listener
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Electron IPC callback signature
function onSteamEvent(channel: string, callback: (...args: any[]) => void) {
  ipcRenderer.on(channel, callback);
  return () => {
    ipcRenderer.removeListener(channel, callback);
  };
}

export {
  sha256sum,
  versions,
  send,
  steamCredentialLogin,
  steamWebtokenLogin,
  steamSubmitSteamGuard,
  steamLogout,
  steamDisconnect,
  steamTrySavedSession,
  steamSetLanguage,
  steamGetInventory,
  steamGetStorageUnits,
  steamInspectStorage,
  steamDepositToStorage,
  steamRetrieveFromStorage,
  steamMoveToStorage,
  steamRenameStorage,
  steamCancelOperation,
  steamGetSavedAccounts,
  steamSwitchAccount,
  steamRemoveAccount,
  onSteamEvent,
  getAppVersion,
  getReadyUpdate,
  installUpdate,
  getProxySettings,
  setProxySettings,
  fetchUrl,
  platform,
  windowMinimize,
  windowMaximize,
  windowClose,
};
