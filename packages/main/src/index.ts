import type { AppInitConfig } from './AppInitConfig.js';
import { createModuleRunner } from './ModuleRunner.js';
import { disallowMultipleAppInstance } from './modules/SingleInstanceApp.js';
import { createWindowManagerModule } from './modules/WindowManager.js';
import { terminateAppOnLastWindowClose } from './modules/ApplicationTerminatorOnLastWindowClose.js';
import { hardwareAccelerationMode } from './modules/HardwareAccelerationModule.js';
import { autoUpdater } from './modules/AutoUpdater.js';
import { allowInternalOrigins } from './modules/BlockNotAllowedOrigins.js';
import { allowExternalUrls } from './modules/ExternalUrls.js';
import { createSteamConnection } from './modules/SteamConnection.js';
import { fetchProxy } from './modules/FetchProxy.js';
import { itemNames } from './modules/ItemNames.js';

export async function initApp(initConfig: AppInitConfig) {
  const moduleRunner = createModuleRunner()
    .init(createWindowManagerModule({ initConfig, openDevTools: import.meta.env.DEV }))
    .init(disallowMultipleAppInstance())
    .init(terminateAppOnLastWindowClose())
    .init(hardwareAccelerationMode({ enable: true }))
    .init(autoUpdater())
    .init(createSteamConnection())
    .init(fetchProxy())
    .init(itemNames())

    // Security
    .init(
      allowInternalOrigins(
        new Set(initConfig.renderer instanceof URL ? [initConfig.renderer.origin] : []),
      ),
    )
    .init(
      allowExternalUrls(
        new Set([
          'https://steamcommunity.com',
          'https://skinport.com',
          'https://buff.163.com',
          'https://csfloat.com',
          'https://csgotrader.app',
        ]),
      ),
    );

  await moduleRunner;
}
