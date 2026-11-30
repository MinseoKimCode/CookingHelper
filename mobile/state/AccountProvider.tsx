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
import type { User } from 'firebase/auth';
import type { BackupData } from '../backup';
import {
  authMessage,
  cloudChanges,
  emptySnapshot,
  hasChanges,
  mergeAccountData,
  snapshot,
  stableJson,
  type CloudSnapshot,
} from '../account';
import * as cloud from '../services/firebase';
import { defaultSettings } from '../services/storage';
import { useAppActions, useKitchen } from './AppProvider';

export type SyncStatus = 'off' | 'signedOut' | 'syncing' | 'synced' | 'error';
interface Account {
  enabled: boolean;
  email: string | null;
  status: SyncStatus;
  /** Still finding out who is signed in, or loading their kitchen right after sign-in. */
  checking: boolean;
  /** Accounts are on and nobody is signed in: the app shows the sign-in screen. */
  needsSignIn: boolean;
  signUp: (email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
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
const empty = (): BackupData => ({ settings: defaultSettings, saved: [], logs: [], nickname: '' });
/** Firebase errors become Korean messages the screen can show as they are. */
async function friendly<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw new Error(authMessage(String((error as { code?: string }).code || '')), { cause: error });
  }
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const kitchen = useKitchen();
  const { restoreBackup } = useAppActions();
  const enabled = cloud.accountsEnabled();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<SyncStatus>(enabled ? 'signedOut' : 'off');
  const [attempt, setAttempt] = useState(0);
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
        const remote = await cloud.loadCloud(uid);
        const local = latest.current;
        const merged = mergeAccountData(local, remote);
        const changes = cloudChanges(remote ? snapshot(remote) : emptySnapshot(), merged);
        if (hasChanges(changes)) await cloud.saveCloud(uid, merged, changes);
        if (stableJson(merged) !== stableJson(local)) await restoreBackup(merged);
        if (merging.current !== uid) return;
        baseline.current = { uid, snap: snapshot(merged) };
        setStatus('synced');
        setLoadedUid(uid);
      } catch {
        if (merging.current === uid) merging.current = null;
        setStatus('error');
        setLoadedUid(uid);
      }
    })();
  }, [user, kitchen.ready, attempt, restoreBackup]);

  /** Sends what changed since the last successful write. Writes run one at a time. */
  function push() {
    const run = writes.current.then(async () => {
      const base = baseline.current;
      if (!base) return;
      const data = latest.current;
      const changes = cloudChanges(base.snap, data);
      if (!hasChanges(changes)) return;
      setStatus('syncing');
      try {
        await cloud.saveCloud(base.uid, data, changes);
        if (baseline.current?.uid === base.uid)
          baseline.current = { uid: base.uid, snap: snapshot(data) };
        setStatus('synced');
      } catch {
        setStatus('error');
      }
    });
    writes.current = run;
    return run;
  }
  useEffect(() => {
    if (!baseline.current) return;
    const timer = setTimeout(() => void push(), SYNC_DELAY);
    return () => clearTimeout(timer);
  }, [kitchen.settings, kitchen.saved, kitchen.logs, kitchen.nickname, status]);

  /** Signing out leaves a clean device, so the next person does not see this kitchen. */
  async function leave() {
    baseline.current = null;
    merging.current = null;
    await restoreBackup(empty());
  }
  const value: Account = {
    enabled,
    email: user?.email ?? null,
    status,
    checking: enabled && (!authKnown || (!!user && loadedUid !== user.uid)),
    needsSignIn: enabled && authKnown && !user,
    signUp: async (email, password) => {
      await friendly(cloud.signUp(email, password));
    },
    signIn: async (email, password) => {
      await friendly(cloud.signIn(email, password));
    },
    resetPassword: (email) => friendly(cloud.resetPassword(email)),
    signOut: async () => {
      await push();
      await friendly(cloud.signOutUser());
      await leave();
    },
    deleteAccount: async (password) => {
      if (!user) return;
      await writes.current;
      await friendly(cloud.deleteAccount(user, password));
      await leave();
    },
    retry: () => {
      if (baseline.current) void push();
      else setAttempt((n) => n + 1);
    },
  };
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
