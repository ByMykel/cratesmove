import { AppModule } from '../AppModule.js';
import { ipcMain, app } from 'electron';
import electronUpdater, { type AppUpdater, type Logger } from 'electron-updater';
import { broadcastToRenderers } from '../broadcastToRenderers.js';

const CHECK_INTERVAL = 4 * 60 * 60 * 1000;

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
      if (!app.isPackaged) return this.#setReadyVersion(null);
      this.#getAutoUpdater().quitAndInstall();
    });
  }

  #registerUpdaterEvents() {
    const updater = this.#getAutoUpdater();
    updater.logger = this.#logger || null;
    updater.fullChangelog = true;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;

    if (import.meta.env.VITE_DISTRIBUTION_CHANNEL) {
      updater.channel = import.meta.env.VITE_DISTRIBUTION_CHANNEL;
    }

    updater.on('update-downloaded', info => this.#setReadyVersion(info.version));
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
