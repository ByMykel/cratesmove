import type { AppModule } from '../AppModule.js';
import type { ModuleContext } from '../ModuleContext.js';
import { ipcMain, safeStorage, app } from 'electron';
import { broadcastToRenderers } from '../broadcastToRenderers.js';
import { debugLog } from '../debugLog.js';
import { join } from 'node:path';
import { readFile, writeFile, unlink, mkdir, access } from 'node:fs/promises';
import SteamUser from 'steam-user';
import GlobalOffensive from 'globaloffensive';
import { LoginSession, EAuthTokenPlatformType, EAuthSessionGuardType } from 'steam-session';

import { resolveItem, getAttributeUint32, type ResolvedItemData } from 'cs2-inventory-resolver';

interface ProxySettings {
  mode: 'none' | 'custom';
  type: 'http' | 'socks5';
  url: string;
}

interface CredentialLoginArgs {
  username: string;
  password: string;
}

interface WebtokenLoginArgs {
  tokenJson: string;
}

interface DepositArgs {
  storageId: string;
  itemIds: string[];
}

interface RetrieveArgs {
  storageId: string;
  itemIds: string[];
}

interface MoveArgs {
  fromStorageId: string;
  toStorageId: string;
  itemIds: string[];
}

interface RenameArgs {
  storageId: string;
  name: string;
}

interface SavedAccountMeta {
  steamId: string;
  personaName: string;
  avatarUrl: string;
  addedAt: number;
}

interface RawInventoryItem {
  id: string | number;
  classid?: string | number;
  instanceid?: string | number;
  def_index: number;
  paint_index?: number;
  quality?: number;
  origin?: number;
  rarity?: number;
  custom_name?: string;
  market_hash_name?: string;
  icon_url?: string;
  casket_id?: string;
  casket_contained_item_count?: number;
  stickers?: { sticker_id?: number }[];
  paint_wear?: number;
  tradable?: boolean;
  attribute?: { def_index: number; value_bytes?: Buffer }[];
  [key: string]: unknown;
}

const STICKER_DEF_INDEX = 1209;
const CHARM_DEF_INDEX = 1355;
const PATCH_DEF_INDEX = 4609;
const CHARM_ATTRIBUTES = [
  { type: 'highlight', attribute: 314 },
  { type: 'sticker_slab', attribute: 321 },
  { type: 'keychain', attribute: 299 },
] as const;

const OPERATION_DELAY_MS = 500;
const OPERATION_TIMEOUT_MS = 5000;
const INVALID_TOKEN_ERESULTS = new Set([5, 15, 35]);
const DEFAULT_PROXY: ProxySettings = { mode: 'none', type: 'http', url: '' };

class SteamConnection implements AppModule {
  #steamUser: SteamUser;
  #csgo: GlobalOffensive;
  #loginSession: LoginSession | null = null;
  #activeSteamId: string | null = null;
  #operationCancelled = false;
  #suppressReconnect = false;
  #sessionPersistent = true;
  #inventoryUpdateTimer: ReturnType<typeof setTimeout> | null = null;
  #proxySettings: ProxySettings = { ...DEFAULT_PROXY };

  constructor() {
    this.#steamUser = new SteamUser();
    this.#csgo = new GlobalOffensive(this.#steamUser);
  }

  enable({ app: electronApp }: ModuleContext): void {
    this.#registerIpcHandlers();
    this.#registerSteamEvents();
    this.#loadProxySettings().then(settings => {
      this.#proxySettings = settings;
      this.#applySteamUserProxy();
    });

    electronApp.on('before-quit', () => {
      if (this.#steamUser.steamID) {
        this.#steamUser.logOff();
      }
    });
  }

  #registerIpcHandlers() {
    ipcMain.handle('steam:credential-login', (_e, creds: CredentialLoginArgs) =>
      this.#credentialLogin(creds),
    );
    ipcMain.handle('steam:webtoken-login', (_e, args: WebtokenLoginArgs) =>
      this.#webtokenLogin(args),
    );
    ipcMain.handle('steam:submit-steam-guard', (_e, code: string) => this.#submitSteamGuard(code));
    ipcMain.handle('steam:logout', () => this.#logout());
    ipcMain.handle('steam:disconnect', () => this.#disconnect());
    ipcMain.handle('steam:try-saved-session', () => this.#trySavedSession());
    ipcMain.handle('steam:get-saved-accounts', () => this.#getSavedAccounts());
    ipcMain.handle('steam:switch-account', (_e, steamId: string) => this.#switchAccount(steamId));
    ipcMain.handle('steam:remove-account', (_e, steamId: string) => this.#removeAccount(steamId));
    ipcMain.handle('steam:get-inventory', () => this.#getInventory());
    ipcMain.handle('steam:get-storage-units', () => this.#getStorageUnits());
    ipcMain.handle('steam:inspect-storage', (_e, id: string) => this.#inspectStorage(id));
    ipcMain.handle('steam:deposit-to-storage', (_e, args: DepositArgs) =>
      this.#depositToStorage(args),
    );
    ipcMain.handle('steam:retrieve-from-storage', (_e, args: RetrieveArgs) =>
      this.#retrieveFromStorage(args),
    );
    ipcMain.handle('steam:move-to-storage', (_e, args: MoveArgs) => this.#moveToStorage(args));
    ipcMain.handle('steam:rename-storage', (_e, args: RenameArgs) => this.#renameStorage(args));
    ipcMain.handle('steam:cancel-operation', () => {
      this.#operationCancelled = true;
    });
    ipcMain.handle('app:get-proxy', () => this.#proxySettings);
    ipcMain.handle('app:set-proxy', (_e, settings: ProxySettings) =>
      this.#setProxySettings(settings),
    );
  }

  #registerSteamEvents() {
    this.#steamUser.on('loggedOn', () => {
      debugLog('steam', 'loggedOn', this.#steamUser.steamID?.toString());
      broadcastToRenderers('steam:gc-status', 'connecting');
      broadcastToRenderers('steam:auth-state', { state: 'connected' });
      this.#steamUser.gamesPlayed([730], true);
      debugLog('gc', 'requested CS2 session');

      // Explicitly request our own persona data so the 'user' event fires
      if (this.#steamUser.steamID) {
        const steamId = this.#steamUser.steamID.toString();
        this.#activeSteamId = steamId;
        this.#steamUser.getPersonas([this.#steamUser.steamID]);

        // Steam may not resend persona data for an account seen earlier in this session
        void this.#loadAccountsMeta().then(accounts => {
          const saved = accounts.find(a => a.steamId === steamId);
          if (saved && this.#activeSteamId === steamId) {
            broadcastToRenderers('steam:user-info', {
              steamId,
              personaName: saved.personaName,
              avatarUrl: saved.avatarUrl,
            });
          }
        });
      }
    });

    this.#steamUser.on(
      'user',
      async (sid: { toString(): string }, user: Record<string, unknown>) => {
        if (sid.toString() === this.#steamUser.steamID?.toString()) {
          const info = {
            steamId: sid.toString(),
            personaName: user.player_name as string,
            avatarUrl: (user.avatar_url_full as string) ?? '',
          };
          broadcastToRenderers('steam:user-info', info);

          // Skip persistence for transient sessions (e.g. webLogonToken login)
          // unless the account already has a saved refresh token from a prior login.
          if (!this.#sessionPersistent) {
            const existingToken = await this.#loadRefreshTokenForAccount(info.steamId);
            if (!existingToken) return;
          }

          // Update saved account meta with fresh persona info
          await this.#upsertAccountMeta({
            steamId: info.steamId,
            personaName: info.personaName,
            avatarUrl: info.avatarUrl,
            addedAt: Date.now(),
          });
          broadcastToRenderers('steam:saved-accounts-updated', await this.#loadAccountsMeta());
        }
      },
    );

    this.#steamUser.on('error', async (err: Error & { eresult?: number }) => {
      debugLog('steam', 'error', {
        message: err.message,
        eresult: err.eresult,
        steamId: this.#activeSteamId,
      });
      broadcastToRenderers('steam:error', { message: err.message, code: err.eresult });
      broadcastToRenderers('steam:auth-state', { state: 'error', error: err.message });

      // Auto-clean stale tokens on invalid token errors
      if (err.eresult && INVALID_TOKEN_ERESULTS.has(err.eresult) && this.#activeSteamId) {
        debugLog('steam', 'invalid token, removing saved account', this.#activeSteamId);
        await this.#clearRefreshTokenForAccount(this.#activeSteamId);
        await this.#removeAccountMeta(this.#activeSteamId);
        await this.#clearLastAccount();
        this.#activeSteamId = null;
        broadcastToRenderers('steam:saved-accounts-updated', await this.#loadAccountsMeta());
      }
    });

    this.#steamUser.on('disconnected', (eresult: number, msg?: string) => {
      debugLog('steam', 'disconnected', { eresult, msg });
      broadcastToRenderers('steam:auth-state', { state: 'disconnected' });

      // Attempt automatic reconnection if we have a saved token
      if (this.#activeSteamId && !this.#suppressReconnect) {
        console.log(`Disconnected (${msg ?? 'unknown'}), attempting reconnection...`);
        this.#attemptReconnect(this.#activeSteamId);
      }
    });

    this.#csgo.on('connectedToGC', () => {
      debugLog('gc', 'connectedToGC');
      this.#sendInventoryUpdate();
    });

    this.#csgo.on('disconnectedFromGC', (reason: number) => {
      debugLog('gc', 'disconnectedFromGC', { reason });
      broadcastToRenderers('steam:gc-status', 'connecting');
    });

    this.#csgo.on('debug', (msg: string) => {
      debugLog('gc', msg);
    });

    this.#steamUser.on('playingState', (blocked: boolean, playingApp: number) => {
      debugLog('steam', 'playingState', { blocked, playingApp });
    });

    this.#csgo.on('itemAcquired', () => {
      this.#sendInventoryUpdate();
    });

    this.#csgo.on('itemRemoved', () => {
      this.#sendInventoryUpdate();
    });

    this.#csgo.on('itemChanged', () => {
      this.#sendInventoryUpdate();
    });
  }

  // --- Proxy settings ---

  #getProxyPath(): string {
    return join(app.getPath('userData'), 'proxy.json');
  }

  async #loadProxySettings(): Promise<ProxySettings> {
    try {
      const data = await readFile(this.#getProxyPath(), 'utf-8');
      return JSON.parse(data);
    } catch {
      return { ...DEFAULT_PROXY };
    }
  }

  async #saveProxySettings(settings: ProxySettings): Promise<void> {
    await writeFile(this.#getProxyPath(), JSON.stringify(settings, null, 2), 'utf-8');
  }

  #getSteamUserProxyOptions(): Record<string, string | null> {
    if (this.#proxySettings.mode === 'custom' && this.#proxySettings.url) {
      if (this.#proxySettings.type === 'socks5') {
        return { httpProxy: null, socksProxy: this.#proxySettings.url };
      }
      return { httpProxy: this.#proxySettings.url, socksProxy: null };
    }
    return { httpProxy: null, socksProxy: null };
  }

  #getSessionProxyOptions(): Record<string, string | undefined> {
    if (this.#proxySettings.mode === 'custom' && this.#proxySettings.url) {
      if (this.#proxySettings.type === 'socks5') {
        return { socksProxy: this.#proxySettings.url };
      }
      return { httpProxy: this.#proxySettings.url };
    }
    return {};
  }

  #applySteamUserProxy(): void {
    this.#steamUser.setOptions(this.#getSteamUserProxyOptions());
  }

  async #setProxySettings(settings: ProxySettings): Promise<void> {
    this.#proxySettings = settings;
    await this.#saveProxySettings(settings);
    this.#applySteamUserProxy();
  }

  // --- Multi-account storage paths ---

  #getAccountsPath(): string {
    return join(app.getPath('userData'), 'accounts.json');
  }

  #getTokenDir(): string {
    return join(app.getPath('userData'), 'tokens');
  }

  #getTokenPathForAccount(steamId: string): string {
    return join(this.#getTokenDir(), `${steamId}.enc`);
  }

  #getLastAccountPath(): string {
    return join(app.getPath('userData'), 'last-account.txt');
  }

  #getLegacyTokenPath(): string {
    return join(app.getPath('userData'), 'session.enc');
  }

  // --- Account metadata ---

  async #loadAccountsMeta(): Promise<SavedAccountMeta[]> {
    try {
      const data = await readFile(this.#getAccountsPath(), 'utf-8');
      return JSON.parse(data);
    } catch {
      return [];
    }
  }

  async #saveAccountsMeta(accounts: SavedAccountMeta[]): Promise<void> {
    try {
      await writeFile(this.#getAccountsPath(), JSON.stringify(accounts, null, 2), 'utf-8');
    } catch (err: unknown) {
      console.error('Failed to save accounts metadata:', err instanceof Error ? err.message : err);
    }
  }

  async #upsertAccountMeta(meta: SavedAccountMeta): Promise<void> {
    const accounts = await this.#loadAccountsMeta();
    const idx = accounts.findIndex(a => a.steamId === meta.steamId);
    if (idx >= 0) {
      // Preserve original addedAt
      accounts[idx] = { ...meta, addedAt: accounts[idx].addedAt };
    } else {
      accounts.push(meta);
    }
    await this.#saveAccountsMeta(accounts);
  }

  async #removeAccountMeta(steamId: string): Promise<void> {
    const accounts = await this.#loadAccountsMeta();
    const filtered = accounts.filter(a => a.steamId !== steamId);
    await this.#saveAccountsMeta(filtered);
  }

  // --- Per-account token storage ---

  async #saveRefreshTokenForAccount(steamId: string, token: string): Promise<void> {
    try {
      if (!safeStorage.isEncryptionAvailable()) {
        console.error('safeStorage encryption unavailable — refresh token NOT persisted.');
        broadcastToRenderers('steam:error', {
          message: 'Cannot save login: secure storage unavailable on this system.',
        });
        return;
      }
      const encrypted = safeStorage.encryptString(token);
      await mkdir(this.#getTokenDir(), { recursive: true });
      await writeFile(this.#getTokenPathForAccount(steamId), encrypted);
    } catch (err: unknown) {
      console.error('Failed to save refresh token:', err instanceof Error ? err.message : err);
      broadcastToRenderers('steam:error', { message: 'Failed to save login token' });
    }
  }

  async #loadRefreshTokenForAccount(steamId: string): Promise<string | null> {
    try {
      if (!safeStorage.isEncryptionAvailable()) {
        console.error('safeStorage encryption unavailable — cannot read saved refresh token.');
        return null;
      }
      const encrypted = await readFile(this.#getTokenPathForAccount(steamId));
      return safeStorage.decryptString(encrypted);
    } catch {
      return null;
    }
  }

  async #clearRefreshTokenForAccount(steamId: string): Promise<void> {
    try {
      await unlink(this.#getTokenPathForAccount(steamId));
    } catch {
      // Already gone or never existed
    }
  }

  // --- Last account ---

  async #saveLastAccount(steamId: string): Promise<void> {
    try {
      await writeFile(this.#getLastAccountPath(), steamId, 'utf-8');
    } catch {
      // Non-fatal
    }
  }

  async #loadLastAccount(): Promise<string | null> {
    try {
      return (await readFile(this.#getLastAccountPath(), 'utf-8')).trim();
    } catch {
      return null;
    }
  }

  async #clearLastAccount(): Promise<void> {
    try {
      await unlink(this.#getLastAccountPath());
    } catch {
      // Already gone
    }
  }

  // --- JWT helper ---

  #extractSteamIdFromToken(token: string): string | null {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
      return payload.sub ?? null;
    } catch {
      return null;
    }
  }

  // --- Legacy migration ---

  async #migrateLegacySession(): Promise<void> {
    const legacyPath = this.#getLegacyTokenPath();
    try {
      await access(legacyPath);
    } catch {
      return; // No legacy file
    }

    try {
      if (!safeStorage.isEncryptionAvailable()) {
        console.error('safeStorage encryption unavailable — skipping legacy session migration.');
        return;
      }
      const encrypted = await readFile(legacyPath);
      const token = safeStorage.decryptString(encrypted);
      const steamId = this.#extractSteamIdFromToken(token);
      if (steamId) {
        await this.#saveRefreshTokenForAccount(steamId, token);
        await this.#upsertAccountMeta({
          steamId,
          personaName: steamId, // Will be updated on login
          avatarUrl: '',
          addedAt: Date.now(),
        });
        await this.#saveLastAccount(steamId);
      }
      await unlink(legacyPath);
    } catch {
      // Migration failed, leave legacy file
    }
  }

  // --- Logoff helper ---

  /**
   * Ensures steam-user is fully logged off before returning.
   * Waits for the 'disconnected' event so internal state is fully reset.
   */
  #logOffCurrent(): Promise<void> {
    return new Promise<void>(resolve => {
      if (!this.#steamUser.steamID) {
        // Not logged on — force logOff anyway to clear any lingering connecting state
        this.#steamUser.logOff();
        resolve();
        return;
      }
      this.#steamUser.once('disconnected', () => resolve());
      this.#steamUser.logOff();
    });
  }

  // --- Reconnect ---

  async #attemptReconnect(steamId: string) {
    const token = await this.#loadRefreshTokenForAccount(steamId);
    debugLog('steam', 'attemptReconnect', { steamId, hasToken: !!token });
    if (!token) return;

    try {
      this.#sessionPersistent = true;
      broadcastToRenderers('steam:auth-state', { state: 'connecting' });
      this.#steamUser.logOn({ refreshToken: token });
    } catch {
      broadcastToRenderers('steam:auth-state', { state: 'disconnected' });
    }
  }

  // --- Session ---

  async #trySavedSession(): Promise<boolean> {
    // Migrate legacy session.enc if present
    await this.#migrateLegacySession();

    const lastSteamId = await this.#loadLastAccount();
    if (!lastSteamId) return false;

    const token = await this.#loadRefreshTokenForAccount(lastSteamId);
    debugLog('steam', 'trySavedSession', { lastSteamId, hasToken: !!token });
    if (!token) return false;

    try {
      this.#activeSteamId = lastSteamId;
      this.#sessionPersistent = true;
      broadcastToRenderers('steam:auth-state', { state: 'connecting' });
      this.#steamUser.logOn({ refreshToken: token });
      return true;
    } catch {
      await this.#clearRefreshTokenForAccount(lastSteamId);
      await this.#removeAccountMeta(lastSteamId);
      await this.#clearLastAccount();
      this.#activeSteamId = null;
      broadcastToRenderers('steam:auth-state', { state: 'disconnected' });
      broadcastToRenderers('steam:saved-accounts-updated', await this.#loadAccountsMeta());
      return false;
    }
  }

  // --- Auth ---

  async #credentialLogin({ username, password }: CredentialLoginArgs) {
    try {
      // Log off current user without deleting their token
      this.#suppressReconnect = true;
      await this.#logOffCurrent();
      this.#suppressReconnect = false;
      this.#sessionPersistent = true;

      this.#loginSession = new LoginSession(
        EAuthTokenPlatformType.SteamClient,
        this.#getSessionProxyOptions(),
      );

      this.#loginSession.on('authenticated', async () => {
        const refreshToken = this.#loginSession!.refreshToken;
        const steamId = this.#extractSteamIdFromToken(refreshToken);

        // Clean up the login session — its polling will cancel and emit a
        // spurious "login attempt has been cancelled" error if we don't.
        this.#loginSession!.removeAllListeners();
        this.#loginSession = null;

        if (steamId) {
          await this.#saveRefreshTokenForAccount(steamId, refreshToken);
          await this.#upsertAccountMeta({
            steamId,
            personaName: username,
            avatarUrl: '',
            addedAt: Date.now(),
          });
          await this.#saveLastAccount(steamId);
          this.#activeSteamId = steamId;
          broadcastToRenderers('steam:saved-accounts-updated', await this.#loadAccountsMeta());
        }

        this.#steamUser.logOn({ refreshToken });
      });

      this.#loginSession.on('error', (err: Error & { eresult?: number }) => {
        broadcastToRenderers('steam:error', { message: err.message, code: err.eresult });
      });

      const startResult = await this.#loginSession.startWithCredentials({
        accountName: username,
        password,
      });

      if (startResult.actionRequired) {
        const guard = startResult.validActions?.find(
          a =>
            a.type === EAuthSessionGuardType.EmailCode ||
            a.type === EAuthSessionGuardType.DeviceCode,
        );

        if (guard) {
          const guardType = guard.type === EAuthSessionGuardType.EmailCode ? 'email' : 'mobile';
          broadcastToRenderers('steam:steam-guard-required', { type: guardType });
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      broadcastToRenderers('steam:error', { message });
      broadcastToRenderers('steam:auth-state', { state: 'error', error: message });
    }
  }

  async #webtokenLogin({ tokenJson }: WebtokenLoginArgs) {
    try {
      this.#suppressReconnect = true;
      await this.#logOffCurrent();
      this.#suppressReconnect = false;

      let parsed: { account_name?: string; token?: string; steamid?: string };
      try {
        parsed = JSON.parse(tokenJson);
      } catch {
        broadcastToRenderers('steam:error', {
          message:
            'Invalid token JSON. Paste the full JSON response from the Steam community page.',
        });
        broadcastToRenderers('steam:auth-state', {
          state: 'error',
          error: 'Invalid token JSON',
        });
        return;
      }

      const { account_name: accountName, token: webLogonToken, steamid: steamID } = parsed;
      if (!accountName || !webLogonToken || !steamID) {
        broadcastToRenderers('steam:error', {
          message: 'Token JSON missing required fields (account_name, token, steamid).',
        });
        broadcastToRenderers('steam:auth-state', {
          state: 'error',
          error: 'Token JSON missing required fields',
        });
        return;
      }

      this.#activeSteamId = steamID;
      this.#sessionPersistent = false;
      broadcastToRenderers('steam:auth-state', { state: 'connecting' });
      this.#steamUser.logOn({ accountName, webLogonToken, steamID });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      broadcastToRenderers('steam:error', { message });
      broadcastToRenderers('steam:auth-state', { state: 'error', error: message });
    }
  }

  async #submitSteamGuard(code: string) {
    if (this.#loginSession) {
      try {
        await this.#loginSession.submitSteamGuardCode(code);
      } catch (err: unknown) {
        broadcastToRenderers('steam:error', {
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  async #logout() {
    const steamId = this.#activeSteamId;
    this.#steamUser.logOff();
    if (steamId) {
      await this.#clearRefreshTokenForAccount(steamId);
      await this.#removeAccountMeta(steamId);
      await this.#clearLastAccount();
      this.#activeSteamId = null;
      broadcastToRenderers('steam:saved-accounts-updated', await this.#loadAccountsMeta());
    }
    broadcastToRenderers('steam:auth-state', { state: 'disconnected' });
  }

  async #disconnect() {
    debugLog('steam', 'disconnect', this.#activeSteamId);
    this.#activeSteamId = null;
    await this.#clearLastAccount();
    await this.#logOffCurrent();
  }

  // --- Multi-account IPC handlers ---

  async #getSavedAccounts(): Promise<SavedAccountMeta[]> {
    return this.#loadAccountsMeta();
  }

  async #switchAccount(steamId: string): Promise<boolean> {
    const token = await this.#loadRefreshTokenForAccount(steamId);
    debugLog('steam', 'switchAccount', { steamId, hasToken: !!token });
    if (!token) {
      await this.#removeAccountMeta(steamId);
      broadcastToRenderers('steam:saved-accounts-updated', await this.#loadAccountsMeta());
      broadcastToRenderers('steam:error', { message: 'No saved token for this account' });
      return false;
    }

    // Prepare before logoff so there is no await between logOff and logOn
    this.#activeSteamId = steamId;
    this.#sessionPersistent = true;
    await this.#saveLastAccount(steamId);

    try {
      this.#suppressReconnect = true;
      await this.#logOffCurrent();
      broadcastToRenderers('steam:auth-state', { state: 'connecting' });
      this.#steamUser.logOn({ refreshToken: token });
      return true;
    } catch {
      broadcastToRenderers('steam:auth-state', {
        state: 'error',
        error: 'Failed to switch account',
      });
      return false;
    } finally {
      this.#suppressReconnect = false;
    }
  }

  async #removeAccount(steamId: string): Promise<void> {
    // If removing the active account, log off
    if (this.#activeSteamId === steamId && this.#steamUser.steamID) {
      this.#steamUser.logOff();
      this.#activeSteamId = null;
      await this.#clearLastAccount();
      broadcastToRenderers('steam:auth-state', { state: 'disconnected' });
    }

    await this.#clearRefreshTokenForAccount(steamId);
    await this.#removeAccountMeta(steamId);
    broadcastToRenderers('steam:saved-accounts-updated', await this.#loadAccountsMeta());
  }

  // --- Inventory ---

  // IDs known to be non-movable system items (from casemove)
  static #EXCLUDED_IDS = new Set(['17293822569110896676', '17293822569102708641']);

  #getInventory() {
    const inventory = this.#csgo.inventory;
    if (!this.#csgo.haveGCSession || !inventory || inventory.length === 0) return [];

    const result = [];
    for (const item of inventory) {
      if (item.def_index === 1201) continue; // Storage units
      if (item.casket_id) continue; // Items inside a storage unit
      if (SteamConnection.#EXCLUDED_IDS.has(String(item.id))) continue; // Known system items
      if (getAttributeUint32(item, 277) === 1) continue; // Free reward items

      try {
        const { _resolved, ...formatted } = this.#formatItem(item);

        if (!formatted.market_hash_name) {
          result.push(SteamConnection.#createErrorItem(item));
          continue;
        }

        result.push({
          ...formatted,
          movable: this.#isItemMovable(item, _resolved),
          _rawData: SteamConnection.#safeStringify(item),
        });
      } catch {
        result.push(SteamConnection.#createErrorItem(item));
      }
    }
    return result;
  }

  /**
   * Determines if an item can be moved to/from a storage unit.
   * Based on casemove's itemProcessorCanBeMoved logic.
   */
  #isItemMovable(item: RawInventoryItem, resolved: ResolvedItemData | null): boolean {
    // Items listed on the Market or under a trade-protection hold can't be moved
    if (resolved && resolved.status !== 'tradable') return false;

    // ★ items (quality 3, e.g. knives/gloves) are always movable
    if (item.quality === 3) return true;

    // Non-marketable collectibles (coins, service medals) are non-movable
    if (resolved?.entity === 'collectible' && !resolved.marketable) return false;

    // Non-marketable pets (e.g. default Pet Chick) are non-movable
    if (resolved?.entity === 'pet' && !resolved.marketable) return false;

    // Promotional music kits (origin 0 = timed drop for default music kit)
    if (resolved?.entity === 'music_kit' && item.origin === 0) return false;

    // Stock weapons are non-movable
    if (resolved?.entity === 'weapon') return false;

    // Unresolved items with no paint are base/stock weapons
    if (!resolved && !item.paint_index) return false;

    return true;
  }

  #getStorageUnits() {
    const inventory = this.#csgo.inventory;
    if (!this.#csgo.haveGCSession || !inventory || inventory.length === 0) return [];
    return inventory
      .filter((item: RawInventoryItem) => item.def_index === 1201)
      .map((item: RawInventoryItem) => ({
        id: String(item.id),
        name: item.custom_name || 'Storage Unit',
        item_count: item.casket_contained_item_count ?? 0,
        custom_name: item.custom_name || null,
      }));
  }

  #inspectStorage(id: string) {
    if (!this.#csgo.inventory?.some((item: RawInventoryItem) => String(item.id) === id)) {
      return Promise.reject(new Error('Storage unit not found'));
    }
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Inspect storage timed out')),
        OPERATION_TIMEOUT_MS,
      );
      this.#csgo.getCasketContents(id, (err: Error | null, items: RawInventoryItem[]) => {
        clearTimeout(timeout);
        if (err) {
          reject(err);
          return;
        }
        resolve(
          (items || []).map((item: RawInventoryItem) => {
            try {
              const { _resolved, ...formatted } = this.#formatItem(item);
              if (!formatted.market_hash_name) {
                return SteamConnection.#createErrorItem(item);
              }
              return {
                ...formatted,
                _rawData: SteamConnection.#safeStringify(item),
              };
            } catch {
              return SteamConnection.#createErrorItem(item);
            }
          }),
        );
      });
    });
  }

  async #depositToStorage({ storageId, itemIds }: DepositArgs) {
    this.#operationCancelled = false;
    try {
      for (let i = 0; i < itemIds.length; i++) {
        if (this.#operationCancelled) {
          broadcastToRenderers('steam:operation-complete', {
            success: false,
            error: 'Operation cancelled',
          });
          return;
        }

        const itemId = itemIds[i];
        broadcastToRenderers('steam:operation-progress', {
          current: i + 1,
          total: itemIds.length,
          itemId,
        });

        await new Promise<void>(resolve => {
          this.#csgo.addToCasket(storageId, itemId);
          const timeout = setTimeout(() => resolve(), OPERATION_TIMEOUT_MS);
          const handler = () => {
            clearTimeout(timeout);
            resolve();
          };
          this.#csgo.once('itemRemoved', handler);
          this.#csgo.once('itemCustomizationNotification', handler);
        });

        if (i < itemIds.length - 1) {
          await this.#delay(OPERATION_DELAY_MS);
        }
      }

      broadcastToRenderers('steam:operation-complete', { success: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Deposit operation failed:', message);
      broadcastToRenderers('steam:operation-complete', { success: false, error: message });
    }
    this.#sendInventoryUpdate();
  }

  async #retrieveFromStorage({ storageId, itemIds }: RetrieveArgs) {
    this.#operationCancelled = false;
    try {
      for (let i = 0; i < itemIds.length; i++) {
        if (this.#operationCancelled) {
          broadcastToRenderers('steam:operation-complete', {
            success: false,
            error: 'Operation cancelled',
          });
          return;
        }

        const itemId = itemIds[i];
        broadcastToRenderers('steam:operation-progress', {
          current: i + 1,
          total: itemIds.length,
          itemId,
        });

        await new Promise<void>(resolve => {
          this.#csgo.removeFromCasket(storageId, itemId);
          const timeout = setTimeout(() => resolve(), OPERATION_TIMEOUT_MS);
          const handler = () => {
            clearTimeout(timeout);
            resolve();
          };
          this.#csgo.once('itemAcquired', handler);
          this.#csgo.once('itemCustomizationNotification', handler);
        });

        if (i < itemIds.length - 1) {
          await this.#delay(OPERATION_DELAY_MS);
        }
      }

      broadcastToRenderers('steam:operation-complete', { success: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Retrieve operation failed:', message);
      broadcastToRenderers('steam:operation-complete', { success: false, error: message });
    }
    this.#sendInventoryUpdate();
  }

  async #moveToStorage({ fromStorageId, toStorageId, itemIds }: MoveArgs) {
    this.#operationCancelled = false;
    const total = itemIds.length;
    try {
      for (let i = 0; i < total; i++) {
        if (this.#operationCancelled) {
          broadcastToRenderers('steam:operation-complete', {
            success: false,
            error: 'Operation cancelled',
          });
          return;
        }

        const itemId = itemIds[i];
        broadcastToRenderers('steam:operation-progress', {
          current: i + 1,
          total,
          itemId,
          phase: 'retrieving',
        });

        // Retrieve item from source storage
        await new Promise<void>(resolve => {
          this.#csgo.removeFromCasket(fromStorageId, itemId);
          const timeout = setTimeout(() => resolve(), OPERATION_TIMEOUT_MS);
          const handler = () => {
            clearTimeout(timeout);
            resolve();
          };
          this.#csgo.once('itemAcquired', handler);
          this.#csgo.once('itemCustomizationNotification', handler);
        });

        await this.#delay(OPERATION_DELAY_MS);

        if (this.#operationCancelled) {
          broadcastToRenderers('steam:operation-complete', {
            success: false,
            error: 'Operation cancelled',
          });
          return;
        }

        broadcastToRenderers('steam:operation-progress', {
          current: i + 1,
          total,
          itemId,
          phase: 'depositing',
        });

        // Deposit item to target storage
        await new Promise<void>(resolve => {
          this.#csgo.addToCasket(toStorageId, itemId);
          const timeout = setTimeout(() => resolve(), OPERATION_TIMEOUT_MS);
          const handler = () => {
            clearTimeout(timeout);
            resolve();
          };
          this.#csgo.once('itemRemoved', handler);
          this.#csgo.once('itemCustomizationNotification', handler);
        });

        if (i < total - 1) {
          await this.#delay(OPERATION_DELAY_MS);
        }
      }

      broadcastToRenderers('steam:operation-complete', { success: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Move operation failed:', message);
      broadcastToRenderers('steam:operation-complete', { success: false, error: message });
    }
    this.#sendInventoryUpdate();
  }

  async #renameStorage({ storageId, name }: RenameArgs) {
    return new Promise<void>((resolve, reject) => {
      const onCustomization = (itemId: string, request: number) => {
        if (String(itemId) !== storageId || request !== 1006) return;
        clearTimeout(timeout);
        this.#csgo.off('itemCustomizationNotification', onCustomization);
        resolve();
      };
      const timeout = setTimeout(() => {
        this.#csgo.off('itemCustomizationNotification', onCustomization);
        reject(new Error('Steam did not respond to the rename request'));
      }, 10000);
      this.#csgo.on('itemCustomizationNotification', onCustomization);
      this.#steamUser.sendToGC(
        730,
        1006,
        {},
        SteamConnection.#encodeModifyItemStringAttr(storageId, name),
      );
    });
  }

  // CMsgModifyItemStringAttr { tool_item_id = 1; subject_item_id = 2; attr_value = 4 }.
  // Since the 2026-10-08 CS2 update the GC ignores the legacy binary NameItem payload
  // that globaloffensive.nameItem() sends: https://github.com/DoctorMcKay/node-globaloffensive/issues/122
  static #encodeModifyItemStringAttr(subjectItemId: string, value: string): Buffer {
    const varint = (n: bigint) => {
      const bytes: number[] = [];
      do {
        let byte = Number(n & 0x7fn);
        n >>= 7n;
        if (n > 0n) byte |= 0x80;
        bytes.push(byte);
      } while (n > 0n);
      return bytes;
    };
    const str = Buffer.from(value, 'utf8');
    return Buffer.concat([
      Buffer.from([0x08, ...varint(0n)]),
      Buffer.from([0x10, ...varint(BigInt(subjectItemId))]),
      Buffer.from([0x22, ...varint(BigInt(str.length))]),
      str,
    ]);
  }

  static #safeStringify(item: RawInventoryItem): string {
    try {
      return JSON.stringify(item, (_key, value) =>
        typeof value === 'bigint' ? value.toString() : value,
      );
    } catch {
      return String(item);
    }
  }

  static #createErrorItem(item: RawInventoryItem) {
    const id = String(item.id ?? `unknown_${Date.now()}`);
    return {
      id,
      classid: '',
      instanceid: '',
      name: '',
      market_hash_name: '',
      image: '',
      tradable: false,
      marketable: false,
      def_index: item.def_index ?? 0,
      paint_index: 0,
      rarity: null,
      entity: null,
      quality: '',
      paint_wear: null,
      custom_name: null,
      attachments: [],
      status: 'tradable',
      trade_hold_expires: null,
      movable: false,
      _parseError: true,
      _rawData: SteamConnection.#safeStringify(item),
    };
  }

  /** Stickers and charms on weapons, or patches on agents. */
  static #getAttachments(item: RawInventoryItem, resolved: ResolvedItemData | null) {
    const entity = resolved?.entity;
    if (entity !== 'skin' && entity !== 'weapon' && entity !== 'agent') return [];

    // name is null when the resolver doesn't know the attachment
    const describe = (type: string, id: number, found: ResolvedItemData | null) => {
      const known = found?.entity === type ? found : null;
      return {
        type,
        id,
        name: known?.name ?? null,
        image: known?.image ?? '',
        marketable: known?.marketable ?? false,
      };
    };

    const type = entity === 'agent' ? 'patch' : 'sticker';
    const defIndex = entity === 'agent' ? PATCH_DEF_INDEX : STICKER_DEF_INDEX;
    const attachments = (item.stickers ?? []).flatMap(sticker =>
      sticker.sticker_id
        ? [
            describe(
              type,
              sticker.sticker_id,
              resolveItem({ def_index: defIndex, stickers: [sticker] }),
            ),
          ]
        : [],
    );

    const charm = CHARM_ATTRIBUTES.find(c => getAttributeUint32(item, c.attribute));
    if (charm) {
      attachments.push(
        describe(
          charm.type,
          getAttributeUint32(item, charm.attribute)!,
          resolveItem({ def_index: CHARM_DEF_INDEX, attribute: item.attribute }),
        ),
      );
    }
    return attachments;
  }

  #formatItem(item: RawInventoryItem) {
    const defIndex = item.def_index ?? 0;
    const paintIndex = item.paint_index ?? 0;

    const resolved = resolveItem(item);

    return {
      id: String(item.id),
      classid: String(item.classid ?? ''),
      instanceid: String(item.instanceid ?? ''),
      name: resolved?.name || item.market_hash_name || item.custom_name || `Item #${defIndex}`,
      market_hash_name: resolved?.name || item.market_hash_name || '',
      image: resolved?.image || item.icon_url || '',
      tradable: item.tradable ?? false,
      marketable: resolved?.marketable ?? false,
      def_index: defIndex,
      paint_index: paintIndex,
      rarity: resolved?.rarity ?? null,
      entity: resolved?.entity ?? null,
      quality: item.quality?.toString() ?? '',
      paint_wear: item.paint_wear ?? null,
      custom_name: item.custom_name || null,
      attachments: SteamConnection.#getAttachments(item, resolved),
      status: resolved?.status ?? 'tradable',
      trade_hold_expires: resolved?.trade_hold_expires ?? null,
      _resolvedData: JSON.stringify(resolved), // Formatted resolver output for debug view
      _resolved: resolved, // Used internally for movability check, stripped before sending
    };
  }

  #sendInventoryUpdate() {
    if (this.#inventoryUpdateTimer) return;
    this.#inventoryUpdateTimer = setTimeout(() => {
      this.#inventoryUpdateTimer = null;
      if (!this.#csgo.haveGCSession) return;
      const items = this.#getInventory();
      broadcastToRenderers('steam:inventory-updated', items);
      const units = this.#getStorageUnits();
      broadcastToRenderers('steam:storage-units-updated', units);
      debugLog('gc', 'inventory sent', { items: items.length, storageUnits: units.length });
      broadcastToRenderers('steam:gc-status', 'connected');
    }, 100);
  }

  #delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export function createSteamConnection() {
  return new SteamConnection();
}
