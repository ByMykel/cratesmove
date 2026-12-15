export type TradeStatus = 'tradable' | 'market_listed' | 'trade_protected';

export interface Attachment {
  type: 'sticker' | 'patch' | 'keychain' | 'highlight' | 'sticker_slab';
  id: number;
  /** Null when the item data doesn't include it. */
  name: string | null;
  /** `name` in the selected language. */
  display_name: string | null;
  image: string;
  marketable: boolean;
}

export interface Rarity {
  id: string;
  name: string;
  display_name: string;
  color: string;
}

export interface InventoryItem {
  id: string;
  classid: string;
  instanceid: string;
  name: string;
  /** `name` in the selected language. */
  display_name: string;
  market_hash_name: string;
  image: string;
  tradable: boolean;
  marketable: boolean;
  movable: boolean;
  /** Trade state of this item instance (from resolver attr 312). */
  status: TradeStatus;
  /** ISO 8601 expiry for a trade hold, or null. */
  trade_hold_expires: string | null;
  def_index: number;
  paint_index?: number;
  rarity: Rarity | null;
  entity: string | null;
  quality?: string;
  paint_wear?: number;
  custom_name?: string;
  /** Stickers, patches and charms applied to this item. */
  attachments?: readonly Attachment[];
  _parseError?: boolean;
  _rawData?: string;
  /** JSON of the cs2-inventory-resolver output for this item (debug view). */
  _resolvedData?: string;
}

export type ItemLocation = { type: 'inventory' } | { type: 'storage'; storageId: string };

export interface NormalizedItem extends InventoryItem {
  location: ItemLocation;
}

export interface StorageUnit {
  id: string;
  name: string;
  item_count: number;
  custom_name?: string;
}

export interface UserInfo {
  steamId: string;
  personaName: string;
  avatarUrl: string;
}

export interface SavedAccountMeta {
  steamId: string;
  personaName: string;
  avatarUrl: string;
  addedAt: number;
}

export type GcStatus = 'connecting' | 'connected';

export type AuthState =
  'disconnected' | 'connecting' | 'waiting-for-steam-guard' | 'connected' | 'error';

export interface OperationProgress {
  current: number;
  total: number;
  itemId: string;
  phase?: 'retrieving' | 'depositing';
}

export interface PriceData {
  metadata: {
    updated_at: string;
    currency: string;
    item_count: number;
  };
  prices: Record<string, number>; // market_hash_name -> price in USD cents
}
