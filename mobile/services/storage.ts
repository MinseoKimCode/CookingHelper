import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import type { CookLog, Recipe, Settings } from '../types';
import { migrateShopping } from '../recipeTools';
import { recoverLocalData } from '../backup';

const KEY = 'hankki.mobile.v1';
// Set once the basic seasonings were offered to an existing user, so clearing them later sticks.
const PANTRY_SEEDED = 'hankki.pantry.seeded.v1';
/**
 * Seasonings almost every kitchen has. They start in the user's pantry so they never count toward
 * "추가로 사도 되는 재료" (one ingredient plus salt and oil would otherwise use up the limit);
 * the user can remove any they do not have.
 */
export const BASIC_PANTRY = [
  '소금',
  '후추',
  '설탕',
  '식용유',
  '올리브유',
  '간장',
  '참기름',
  '식초',
  '깨',
];
export interface Stored {
  saved: Recipe[];
  settings: Settings;
  viewer: string;
  nickname: string;
  logs: CookLog[];
}
export const defaultSettings: Settings = {
  ingredients: [],
  pantry: BASIC_PANTRY,
  excluded: [],
  level: 0,
  servings: 2,
  cuisine: 'all',
  maxExtraIngredients: 2,
  resultCount: 6,
  diet: 'none',
};
// Local HTTP on mobile browsers supports getRandomValues even when randomUUID is unavailable.
function createViewerId() {
  const bytes = Crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
/** JSON with sorted object keys, so key order alone never looks like a change. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
export async function loadStorage(): Promise<Stored> {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw) {
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new Error('Invalid storage');
      // Migration fills in fields (e.g. an empty shopping list); that is not corruption.
      const migrated = {
        ...data.settings,
        shopping: migrateShopping(data.settings?.shopping),
      };
      const recovered = recoverLocalData({ ...data, settings: migrated }, defaultSettings);
      if (
        stable(recovered.settings) !== stable(migrated) ||
        recovered.saved.length !== data.saved?.length ||
        recovered.logs.length !== data.logs?.length
      )
        await AsyncStorage.setItem(KEY + '.corrupt', raw);
      // Users from before the basic pantry existed had an empty one: offer it once.
      if (!(await AsyncStorage.getItem(PANTRY_SEEDED))) {
        if (!recovered.settings.pantry.length)
          recovered.settings = { ...recovered.settings, pantry: BASIC_PANTRY };
        await AsyncStorage.setItem(PANTRY_SEEDED, '1');
      }
      return {
        ...recovered,
        viewer:
          typeof data.viewer === 'string' &&
          /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(data.viewer)
            ? data.viewer
            : createViewerId(),
      };
    } catch {
      // Preserve corrupt data before recovered defaults are saved.
      await AsyncStorage.setItem(KEY + '.corrupt', raw);
    }
  }
  // Import saved recipe snapshots from the earlier browser app on the same origin.
  const legacy = await AsyncStorage.getItem('hankki');
  let saved: Recipe[] = [];
  try {
    const data = JSON.parse(legacy || '{}');
    if (Array.isArray(data.savedRecipes))
      saved = recoverLocalData({ saved: data.savedRecipes }, defaultSettings).saved;
  } catch {
    /* Start clean if old storage was corrupt. */
  }
  const oldViewer = await AsyncStorage.getItem('hankki.community.viewer');
  const oldNickname = await AsyncStorage.getItem('hankki.community.nickname');
  await AsyncStorage.setItem(PANTRY_SEEDED, '1');
  return {
    saved,
    settings: defaultSettings,
    logs: [],
    viewer:
      oldViewer && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(oldViewer)
        ? oldViewer
        : createViewerId(),
    nickname: oldNickname || '',
  };
}
export const saveStorage = (data: Stored) => AsyncStorage.setItem(KEY, JSON.stringify(data));
