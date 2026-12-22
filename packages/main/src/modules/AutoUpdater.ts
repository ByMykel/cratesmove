import { AppModule } from '../AppModule.js';
import { ipcMain, app, shell } from 'electron';
import electronUpdater, { type AppUpdater, type Logger, type UpdateInfo } from 'electron-updater';
import { broadcastToRenderers } from '../broadcastToRenderers.js';

const CHECK_INTERVAL = 4 * 60 * 60 * 1000;
const DOWNLOAD_PAGE = 'https://github.com/ByMykel/cratesmove/releases/latest';

// macOS only installs updates of signed apps and this one isn't, so there the
// button opens the download page instead.
const CAN_INSTALL = process.platform !== 'darwin';

export class AutoUpdater implements AppModule {
  readonly #logger: Logger | null;
  #readyVersion: string | null = null;

  constructor({ logger = null }: { logger?: Logger | null | undefined } = {}) {
    this.#logger = logger;
  }

  enable(): void {
    this.#registerIpcHandlers();
    this.#registerUpdaterEvents();
    void this.#check();
    setInterval(() => void this.#check(), CHECK_INTERVAL);
  }

  #getAutoUpdater(): AppUpdater {
    // Using destructuring to access autoUpdater due to the CommonJS module of 'electron-updater'.
    // It is a workaround for ESM compatibility issues, see https://github.com/electron-userland/electron-builder/issues/7976.
    const { autoUpdater } = electronUpdater;
    return autoUpdater;
  }

  #setReadyVersion(version: string | null) {
    this.#readyVersion = version;
    broadcastToRenderers('app:update-ready', version);
  }

  #registerIpcHandlers() {
    ipcMain.handle('app:get-version', () => app.getVersion());
    // The update can be ready before the window listens, so it asks too.
    ipcMain.handle('app:get-ready-update', () => this.#readyVersion);
    ipcMain.handle('app:install-update', () => {
      if (!CAN_INSTALL) return shell.openExternal(DOWNLOAD_PAGE);
      if (!app.isPackaged) return this.#setReadyVersion(null);
      this.#getAutoUpdater().quitAndInstall();
    });
  }

  #registerUpdaterEvents() {
    const updater = this.#getAutoUpdater();
    updater.logger = this.#logger || null;
    updater.fullChangelog = true;
    updater.autoDownload = CAN_INSTALL;
    updater.autoInstallOnAppQuit = CAN_INSTALL;

    if (import.meta.env.VITE_DISTRIBUTION_CHANNEL) {
      updater.channel = import.meta.env.VITE_DISTRIBUTION_CHANNEL;
    }

    updater.on(CAN_INSTALL ? 'update-downloaded' : 'update-available', (info: UpdateInfo) =>
      this.#setReadyVersion(info.version),
    );
  }

  async #check() {
    // A downloaded update waits for a restart, checking again would download it again.
    if (this.#readyVersion) return;
    if (!app.isPackaged) {
      // Updates can't run in development, so one is faked to show the update button.
      await new Promise(resolve => setTimeout(resolve, 1500));
      return this.#setReadyVersion('99.0.0');
    }
    try {
      await this.#getAutoUpdater().checkForUpdates();
    } catch (error) {
      this.#logger?.error(error);
    }
  }
}

export function autoUpdater(...args: ConstructorParameters<typeof AutoUpdater>) {
  return new AutoUpdater(...args);
}
