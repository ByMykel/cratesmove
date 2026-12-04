import type { AppModule } from '../AppModule.js';
import { app, ipcMain, net } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const API_URL = 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api';
const LANGUAGES = new Set(['zh-CN']);
const CACHE_TTL = 24 * 60 * 60 * 1000;

interface CacheFile {
  fetchedAt: number;
  names: Record<string, string>;
}

type Json = { [key: string]: Json } | Json[] | string | number | boolean | null;

function cachePath(language: string): string {
  return join(app.getPath('userData'), `item-names-${language}.json`);
}

async function readCache(language: string): Promise<CacheFile | null> {
  try {
    return JSON.parse(await readFile(cachePath(language), 'utf-8'));
  } catch {
    return null;
  }
}

async function fetchInventory(language: string): Promise<Json> {
  const res = await net.fetch(`${API_URL}/${language}/inventory.json`);
  if (!res.ok) throw new Error(`Failed to fetch ${language} item names: ${res.status}`);
  return res.json();
}

function pairNames(en: Json, translated: Json, out: Record<string, string>) {
  if (!en || !translated || typeof en !== 'object' || typeof translated !== 'object') return;
  const a = en as Record<string, Json>;
  const b = translated as Record<string, Json>;
  if (typeof a.name === 'string' && typeof b.name === 'string' && a.name !== b.name) {
    out[a.name] = b.name;
  }
  for (const key of Object.keys(a)) pairNames(a[key], b[key], out);
}

async function getItemNames(language: string): Promise<Record<string, string>> {
  if (!LANGUAGES.has(language)) throw new Error(`Unsupported language: ${language}`);

  const cached = await readCache(language);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) return cached.names;

  try {
    const [en, translated] = await Promise.all([fetchInventory('en'), fetchInventory(language)]);
    const names: Record<string, string> = {};
    pairNames(en, translated, names);
    const file: CacheFile = { fetchedAt: Date.now(), names };
    await writeFile(cachePath(language), JSON.stringify(file)).catch(console.error);
    return names;
  } catch (err) {
    if (cached) return cached.names;
    throw err;
  }
}

export function itemNames(): AppModule {
  return {
    enable() {
      ipcMain.handle('app:get-item-names', (_e, language: string) => getItemNames(language));
    },
  };
}
