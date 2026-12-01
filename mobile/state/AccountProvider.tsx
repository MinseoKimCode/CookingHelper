// Signs the user in with Firebase and keeps their kitchen (fridge, pantry, settings, saved recipes,
// cooking logs) in their account. The device copy stays the one the screens read and write;
// this provider mirrors it to Firestore and fills it from the account on sign-in.
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from 'firebase/auth';
import type { BackupData } from '../backup';
import type { CookLog } from '../types';
import {
  authMessage,
  cloudChanges,
  emptySnapshot,
  hasChanges,
  mergeAccountData,
  mergeSince,
  readSnapshot,
  snapshot,
  stableJson,
  storeSnapshot,
  type CloudChanges,
  type CloudSnapshot,
} from '../account';
import * as cloud from '../services/firebase';
import { community } from '../services/community';
import { defaultSettings } from '../services/storage';
import { useAppActions, useKitchen } from './AppProvider';

export type SyncStatus = 'off' | 'signedOut' | 'syncing' | 'synced' | 'photos' | 'error';
interface Account {
  enabled: boolean;
  email: string | null;
  /** Signed in as a guest (anonymous account): data lives on this device until upgraded. */
  guest: boolean;
  status: SyncStatus;
  /** Still finding out who is signed in, or loading their kitchen right after sign-in. */
  checking: boolean;
  /** Accounts are on and nobody is signed in: the app shows the sign-in screen. */
  needsSignIn: boolean;
  signUp: (email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signInGuest: () => Promise<void>;
  /** Keeps the guest's kitchen and posts under a new email account. */
  upgrade: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  retry: () => void;
}
const AccountContext = createContext<Account | null>(null);
export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw new Error('useAccount must be used inside AccountProvider');
  return value;
}

const SYNC_DELAY = 1500;
// Fingerprints of what this device last synced, per account: the base for the next merge.
const SYNCED_KEY = 'hankki.account.synced.v1';
async function loadSynced() {
  try {
    return readSnapshot(JSON.parse((await AsyncStorage.getItem(SYNCED_KEY)) || 'null'));
  } catch {
    return null;
  }
}
const empty = (): BackupData => ({ settings: defaultSettings, saved: [], logs: [], nickname: '' });
/** Firebase errors become Korean messages the screen can show as they are. */
async function friendly<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw new Error(authMessage(String((error as { code?: string }).code || '')), { cause: error });
  }
}

const withoutPhoto = ({ photo: _photo, ...log }: CookLog): CookLog => log;
/**
 * Writes the changes. Firestore rules from before log photos reject a log that has one, which
 * would hold back every other change; then the same changes go again without the photos, which
 * stay on this device. Returns the data as the account now holds it, and whether photos were left out.
 *
 * Only the logs sent without their photo are remembered that way, so they are tried again with
 * the photo on the next change (and get it once the rules allow photos), while a reload keeps
 * the device's photo instead of taking the account's photo-less copy.
 */
async function save(uid: string, data: BackupData, changes: CloudChanges) {
  try {
    await cloud.saveCloud(uid, data, changes);
    return { sent: data, photosLeft: false };
  } catch (error) {
    const denied = (error as { code?: string }).code === 'permission-denied';
    if (!denied || !changes.logs.some((log) => log.photo)) throw error;
    await cloud.saveCloud(uid, data, { ...changes, logs: changes.logs.map(withoutPhoto) });
    const stripped = new Set(changes.logs.filter((log) => log.photo).map((log) => log.id));
    const logs = data.logs.map((log) => (stripped.has(log.id) ? withoutPhoto(log) : log));
    return { sent: { ...data, logs }, photosLeft: true };
  }
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const kitchen = useKitchen();
  const { restoreBackup } = useAppActions();
  const enabled = cloud.accountsEnabled();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<SyncStatus>(enabled ? 'signedOut' : 'off');
  const [attempt, setAttempt] = useState(0);
  const [, setRevision] = useState(0);
  const [authKnown, setAuthKnown] = useState(!enabled);
  // The user whose sign-in merge has finished (or failed, so they still get in and can retry).
  const [loadedUid, setLoadedUid] = useState<string | null>(null);
  const latest = useRef<BackupData>(empty());
  latest.current = {
    settings: kitchen.settings,
    saved: kitchen.saved,
    logs: kitchen.logs,
    nickname: kitchen.nickname,
  };
  // What the account holds, per signed-in user; null until the sign-in merge has finished.
  const baseline = useRef<{ uid: string; snap: CloudSnapshot } | null>(null);
  const merging = useRef<string | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());

  useEffect(
    () =>
      cloud.watchUser((next) => {
        setUser(next);
        setAuthKnown(true);
        if (!next) {
          baseline.current = null;
          merging.current = null;
          setStatus('signedOut');
        }
      }),
    [],
  );

  // Sign-in: join the device data with the account once the device data is loaded.
  useEffect(() => {
    if (!user || !kitchen.ready || merging.current === user.uid) return;
    const uid = user.uid;
    merging.current = uid;
    baseline.current = null;
    setStatus('syncing');
    void (async () => {
      try {
        const [remote, synced] = await Promise.all([cloud.loadCloud(uid), loadSynced()]);
        const local = latest.current;
        // Same account as last time on this device: keep changes that never reached the account.
        // Otherwise (a fresh sign-in) the account's kitchen wins.
        const merged =
          remote && synced?.uid === uid
            ? mergeSince(synced.snap, local, remote)
            : mergeAccountData(local, remote);
        const changes = cloudChanges(remote ? snapshot(remote) : emptySnapshot(), merged);
        const saved = hasChanges(changes)
          ? await save(uid, merged, changes)
          : { sent: merged, photosLeft: false };
        if (stableJson(merged) !== stableJson(local)) await restoreBackup(merged);
        if (merging.current !== uid) return;
        remember(uid, snapshot(saved.sent));
        setStatus(saved.photosLeft ? 'photos' : 'synced');
        setLoadedUid(uid);
      } catch {
        if (merging.current === uid) merging.current = null;
        setStatus('error');
        setLoadedUid(uid);
      }
    })();
  }, [user, kitchen.ready, attempt, restoreBackup]);

  function remember(uid: string, snap: CloudSnapshot) {
    baseline.current = { uid, snap };
    void AsyncStorage.setItem(SYNCED_KEY, JSON.stringify(storeSnapshot(uid, snap))).catch(
      () => undefined,
    );
  }
  /**
   * Sends what changed since the last successful write. Writes run one at a time. Resolves false
   * when the device holds changes the account does not have (a failed write, or no sign-in merge yet).
   */
  function push(): Promise<boolean> {
    const run = writes.current.then(async () => {
      const base = baseline.current;
      if (!base) return false;
      const data = latest.current;
      const changes = cloudChanges(base.snap, data);
      if (!hasChanges(changes)) return true;
      setStatus('syncing');
      try {
        const saved = await save(base.uid, data, changes);
        if (baseline.current?.uid === base.uid) remember(base.uid, snapshot(saved.sent));
        setStatus(saved.photosLeft ? 'photos' : 'synced');
        return true;
      } catch {
        setStatus('error');
        return false;
      }
    });
    writes.current = run.then(() => undefined);
    return run;
  }
  useEffect(() => {
    if (!baseline.current) return;
    const timer = setTimeout(() => void push(), SYNC_DELAY);
    return () => clearTimeout(timer);
  }, [kitchen.settings, kitchen.saved, kitchen.logs, kitchen.nickname, status]);

  const pushRef = useRef(push);
  pushRef.current = push;
  // Leaving the app: send pending changes now instead of waiting for the sync delay.
  useEffect(() => {
    const flush = () => void pushRef.current();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) window.addEventListener('pagehide', flush);
    return () => {
      subscription.remove();
      if (web) window.removeEventListener('pagehide', flush);
    };
  }, []);

  /** Signing out leaves a clean device, so the next person does not see this kitchen. */
  async function leave() {
    baseline.current = null;
    merging.current = null;
    await AsyncStorage.removeItem(SYNCED_KEY).catch(() => undefined);
    await restoreBackup(empty());
  }
  const value: Account = {
    enabled,
    email: user?.email ?? null,
    guest: !!user?.isAnonymous,
    status,
    checking: enabled && (!authKnown || (!!user && loadedUid !== user.uid)),
    needsSignIn: enabled && authKnown && !user,
    signUp: async (email, password) => {
      await friendly(cloud.signUp(email, password));
    },
    signIn: async (email, password) => {
      await friendly(cloud.signIn(email, password));
    },
    signInGuest: async () => {
      await friendly(cloud.signInGuest());
    },
    upgrade: async (email, password) => {
      await push();
      // Same user id, so the sync keeps going; Firebase updates the user in place, so redraw.
      await friendly(cloud.upgradeGuest(email, password));
      setRevision((n) => n + 1);
    },
    resetPassword: (email) => friendly(cloud.resetPassword(email)),
    signOut: async () => {
      // Signing out clears this device; never while it holds records the account does not have.
      if (!(await push()))
        throw new Error(
          '계정에 아직 저장하지 못한 기록이 있어요. 지금 로그아웃하면 사라지니 인터넷 연결을 확인하고 다시 시도해주세요.',
        );
      await friendly(cloud.signOutUser());
      await leave();
    },
    deleteAccount: async (password) => {
      if (!user) return;
      await writes.current;
      await friendly(cloud.deleteAccount(user, password, () => community.deleteMine()));
      await leave();
    },
    retry: () => {
      if (baseline.current) void push();
      else setAttempt((n) => n + 1);
    },
  };
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
