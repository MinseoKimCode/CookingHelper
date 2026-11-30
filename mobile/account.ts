// Pure rules for syncing one user's kitchen with their account (Firestore). No Firebase imports,
// so the merge and change detection are unit-tested in plain Node.
import type { BackupData } from './backup';
import type { CookLog, Recipe } from './types';

export const MAX_LOGS = 500;

/** JSON with sorted object keys and no undefined fields, so key order never looks like a change. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Firestore document IDs cannot contain "/" or be "." / "..": encode recipe and log IDs. */
export const cloudId = (id: string) => encodeURIComponent(id).replace(/\./g, '%2E');

/**
 * Signing in on a device: the account's settings (fridge, pantry, preferences) win, because they
 * are what the user built on their account. Saved recipes and cooking logs are joined by ID, so
 * whatever was made on this device before signing in is kept. A new account takes the device data.
 */
export function mergeAccountData(local: BackupData, remote: BackupData | null): BackupData {
  if (!remote) return local;
  const savedIds = new Set(remote.saved.map((recipe) => recipe.id));
  const logIds = new Set(remote.logs.map((log) => log.id));
  return {
    settings: remote.settings,
    nickname: remote.nickname || local.nickname,
    saved: [...remote.saved, ...local.saved.filter((recipe) => !savedIds.has(recipe.id))],
    logs: sortLogs([...remote.logs, ...local.logs.filter((log) => !logIds.has(log.id))]).slice(
      0,
      MAX_LOGS,
    ),
  };
}

/** Newest first, like the app's own list (new logs are prepended). */
export function sortLogs(logs: CookLog[]): CookLog[] {
  return [...logs].sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? 1 : a.id > b.id ? -1 : 0) : a.date < b.date ? 1 : -1,
  );
}

/** 53-bit string hash (cyrb53): snapshots keep fingerprints, not copies of every recipe. */
export function fingerprint(text: string): string {
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const print = (value: unknown) => fingerprint(stableJson(value));
const profileOf = (data: BackupData) => ({ settings: data.settings, nickname: data.nickname });

/**
 * What this device last wrote to (or read from) the account, as fingerprints. It is the common
 * ancestor for the next merge, and is kept on the device so it survives restarts.
 */
export interface CloudSnapshot {
  profile: string;
  saved: Map<string, string>;
  logs: Map<string, string>;
}
export const emptySnapshot = (): CloudSnapshot => ({
  profile: '',
  saved: new Map(),
  logs: new Map(),
});
const byId = <T extends { id: string }>(items: T[]) =>
  new Map(items.map((item) => [item.id, print(item)]));
export function snapshot(data: BackupData): CloudSnapshot {
  return {
    profile: print(profileOf(data)),
    saved: byId(data.saved),
    logs: byId(data.logs),
  };
}

export interface CloudChanges {
  profile: boolean;
  /** New or edited saved recipes, with their position in the list (0 = newest). */
  saved: { recipe: Recipe; position: number; created: boolean }[];
  removedSaved: string[];
  logs: CookLog[];
  removedLogs: string[];
}
export function cloudChanges(before: CloudSnapshot, data: BackupData): CloudChanges {
  const after = snapshot(data);
  return {
    profile: before.profile !== after.profile,
    saved: data.saved.flatMap((recipe, position) =>
      before.saved.get(recipe.id) === after.saved.get(recipe.id)
        ? []
        : [{ recipe, position, created: !before.saved.has(recipe.id) }],
    ),
    removedSaved: [...before.saved.keys()].filter((id) => !after.saved.has(id)),
    logs: data.logs.filter((log) => before.logs.get(log.id) !== after.logs.get(log.id)),
    removedLogs: [...before.logs.keys()].filter((id) => !after.logs.has(id)),
  };
}
export const hasChanges = (changes: CloudChanges) =>
  changes.profile ||
  changes.saved.length > 0 ||
  changes.removedSaved.length > 0 ||
  changes.logs.length > 0 ||
  changes.removedLogs.length > 0;

/** Korean messages for the Firebase Auth error codes a user can cause. */
export function authMessage(code: string): string {
  switch (code) {
    case 'auth/email-already-in-use':
      return '이미 가입된 이메일이에요. 로그인해주세요.';
    case 'auth/invalid-email':
      return '이메일 주소를 확인해주세요.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return '비밀번호는 6자 이상으로 정해주세요.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return '이메일 또는 비밀번호가 맞지 않아요.';
    case 'auth/too-many-requests':
      return '시도가 너무 많아요. 잠시 후 다시 시도해주세요.';
    case 'auth/network-request-failed':
      return '인터넷 연결을 확인해주세요.';
    case 'auth/requires-recent-login':
      return '보안을 위해 다시 로그인한 뒤 탈퇴해주세요.';
    case 'auth/admin-restricted-operation':
      return '게스트로 시작하기가 아직 켜져 있지 않아요. 이메일로 가입해 주세요.';
    case 'auth/credential-already-in-use':
      return '이미 가입된 이메일이에요. 다른 이메일을 쓰거나, 로그아웃 후 그 계정으로 로그인해 주세요.';
    case 'auth/operation-not-allowed':
      return '이메일 가입이 아직 켜져 있지 않아요. 관리자에게 문의해주세요.';
    default:
      return '계정 처리 중 문제가 생겼어요. 잠시 후 다시 시도해주세요.';
  }
}

/** One list joined against the last synced state: the side that changed an item wins. */
function mergeList<T extends { id: string }>(base: Map<string, string>, local: T[], remote: T[]) {
  const localById = new Map(local.map((item) => [item.id, item]));
  const remoteById = new Map(remote.map((item) => [item.id, item]));
  const changed = (item: T) => print(item) !== base.get(item.id);
  // Added on another device (or edited there while untouched here) first, then this device's list.
  const fromRemote = remote.filter((item) => {
    const mine = localById.get(item.id);
    if (mine) return changed(item) && !changed(mine);
    return !base.has(item.id) || changed(item); // missing here: deleted here unless edited there
  });
  const fromLocal = local.flatMap((item) => {
    if (fromRemote.some((other) => other.id === item.id)) return [];
    const theirs = remoteById.get(item.id);
    if (theirs) return [item];
    return !base.has(item.id) || changed(item) ? [item] : []; // deleted there unless edited here
  });
  return [...fromRemote, ...fromLocal];
}

/**
 * Restarting the app while still signed in. The device copy may hold changes that never reached
 * the account (closed within the sync delay, offline, a failed write), and the account may hold
 * changes from another device. Compared with what was last synced, whichever side changed wins;
 * when both changed the same thing, this device wins, because it is the one in the user's hand.
 */
export function mergeSince(base: CloudSnapshot, local: BackupData, remote: BackupData): BackupData {
  const profile = print(profileOf(local)) !== base.profile ? local : remote;
  return {
    settings: profile.settings,
    nickname: profile.nickname,
    saved: mergeList(base.saved, local.saved, remote.saved),
    logs: sortLogs(mergeList(base.logs, local.logs, remote.logs)).slice(0, MAX_LOGS),
  };
}

/** The snapshot as plain JSON for device storage. */
export interface StoredSnapshot {
  uid: string;
  profile: string;
  saved: [string, string][];
  logs: [string, string][];
}
export const storeSnapshot = (uid: string, snap: CloudSnapshot): StoredSnapshot => ({
  uid,
  profile: snap.profile,
  saved: [...snap.saved],
  logs: [...snap.logs],
});
export function readSnapshot(value: unknown): { uid: string; snap: CloudSnapshot } | null {
  const v = value as Partial<StoredSnapshot> | null;
  if (
    !v ||
    typeof v.uid !== 'string' ||
    typeof v.profile !== 'string' ||
    !Array.isArray(v.saved) ||
    !Array.isArray(v.logs)
  )
    return null;
  return {
    uid: v.uid,
    snap: { profile: v.profile, saved: new Map(v.saved), logs: new Map(v.logs) },
  };
}
