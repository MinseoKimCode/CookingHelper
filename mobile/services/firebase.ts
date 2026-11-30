// Firebase account and per-user kitchen data (Firestore).
//
//   users/{uid}                     settings (fridge, pantry, preferences), nickname
//   users/{uid}/savedRecipes/{id}   one saved recipe each (JSON text, savedAt for order)
//   users/{uid}/cookLogs/{id}       one cooking log each
//
// The web config below is public by design: access is limited by firestore.rules.
// Without EXPO_PUBLIC_FIREBASE_API_KEY accounts are off and the app keeps data on the device only.
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  serverTimestamp,
  writeBatch,
  type Firestore,
  type WriteBatch,
} from 'firebase/firestore';
import { recoverLocalData, type BackupData } from '../backup';
import { cloudId, sortLogs, type CloudChanges } from '../account';
import { defaultSettings } from './storage';
import { createAuth } from './firebaseAuth';

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};
const emulator = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;

let services: { auth: Auth; db: Firestore } | null | undefined;
function firebase() {
  if (services !== undefined) return services;
  if (!config.apiKey || !config.projectId) return (services = null);
  const app = getApps().length ? getApp() : initializeApp(config);
  const auth = createAuth(app);
  // Long polling: some mobile networks and proxies break Firestore's streaming connection.
  const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  if (emulator) {
    connectAuthEmulator(auth, `http://${emulator}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, emulator, 8080);
  }
  return (services = { auth, db });
}

export const accountsEnabled = () => !!firebase();

export function watchUser(listener: (user: User | null) => void) {
  const f = firebase();
  if (!f) return () => undefined;
  return onAuthStateChanged(f.auth, listener);
}
function required() {
  const f = firebase();
  if (!f)
    throw Object.assign(new Error('accounts disabled'), { code: 'auth/operation-not-allowed' });
  return f;
}
export const signUp = (email: string, password: string) =>
  createUserWithEmailAndPassword(required().auth, email.trim(), password);
/**
 * A guest: a Firebase anonymous account, so the kitchen still syncs and community posts still
 * belong to someone. It lives on this device only until it is turned into an email account.
 */
export const signInGuest = () => signInAnonymously(required().auth);

/** Turns the guest into an email account: same user id, so everything it saved stays. */
export async function upgradeGuest(email: string, password: string) {
  const user = required().auth.currentUser;
  if (!user?.isAnonymous)
    throw Object.assign(new Error('not a guest'), { code: 'auth/internal-error' });
  const result = await linkWithCredential(
    user,
    EmailAuthProvider.credential(email.trim(), password),
  );
  return result.user;
}

export const signIn = (email: string, password: string) =>
  signInWithEmailAndPassword(required().auth, email.trim(), password);
export const resetPassword = (email: string) =>
  sendPasswordResetEmail(required().auth, email.trim());
export const signOutUser = () => signOut(required().auth);

/** The signed-in user's ID token for our own server, or null when nobody is signed in. */
export async function idToken(): Promise<string | null> {
  const f = firebase();
  const user = f?.auth.currentUser;
  return user ? user.getIdToken() : null;
}

const userDoc = (db: Firestore, uid: string) => doc(db, 'users', uid);
const savedCol = (db: Firestore, uid: string) => collection(db, 'users', uid, 'savedRecipes');
const logsCol = (db: Firestore, uid: string) => collection(db, 'users', uid, 'cookLogs');
/** Firestore rejects undefined fields; a JSON round trip drops them. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** The account's kitchen, validated like a backup file; null for an account with no data yet. */
export async function loadCloud(uid: string): Promise<BackupData | null> {
  const { db } = required();
  const profile = await getDoc(userDoc(db, uid));
  if (!profile.exists()) return null;
  const [savedDocs, logDocs] = await Promise.all([
    getDocs(savedCol(db, uid)),
    getDocs(logsCol(db, uid)),
  ]);
  const saved = savedDocs.docs
    .map((d) => d.data())
    .sort((a, b) => Number(b.savedAt) - Number(a.savedAt))
    .flatMap((d) => {
      try {
        return [JSON.parse(String(d.json))];
      } catch {
        return [];
      }
    });
  const data = profile.data();
  const recovered = recoverLocalData(
    {
      settings: data.settings,
      nickname: data.nickname,
      saved,
      logs: logDocs.docs.map((d) => d.data()),
    },
    defaultSettings,
  );
  return { ...recovered, logs: sortLogs(recovered.logs) };
}

/** Writes only what changed, in batches under Firestore's 500-operation limit. */
export async function saveCloud(uid: string, data: BackupData, changes: CloudChanges) {
  const { db } = required();
  const batches: WriteBatch[] = [];
  let count = 0;
  const batch = () => {
    if (!batches.length || count >= 400) {
      batches.push(writeBatch(db));
      count = 0;
    }
    count++;
    return batches[batches.length - 1]!;
  };
  if (changes.profile)
    batch().set(userDoc(db, uid), {
      settings: plain(data.settings),
      nickname: data.nickname,
      updatedAt: serverTimestamp(),
    });
  const now = Date.now();
  for (const { recipe, position, created } of changes.saved)
    batch().set(
      doc(savedCol(db, uid), cloudId(recipe.id)),
      {
        id: recipe.id,
        name: recipe.name,
        json: JSON.stringify(recipe),
        ...(created && { savedAt: now - position }),
      },
      { merge: true },
    );
  for (const id of changes.removedSaved) batch().delete(doc(savedCol(db, uid), cloudId(id)));
  for (const log of changes.logs) batch().set(doc(logsCol(db, uid), cloudId(log.id)), plain(log));
  for (const id of changes.removedLogs) batch().delete(doc(logsCol(db, uid), cloudId(id)));
  for (const b of batches) await b.commit();
}

/**
 * Account deletion (required by the app stores). The password is checked first: Firebase only
 * deletes a recently signed-in user, and the data must not go while the sign-in stays.
 */
export async function deleteAccount(
  user: User,
  password: string,
  beforeDelete?: () => Promise<unknown>,
) {
  const { db } = required();
  // A guest has no password; Firebase lets a freshly signed-in anonymous user go without one.
  if (!user.isAnonymous)
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password));
  // Server-side data of this account (community posts), while the sign-in still proves who it is.
  if (beforeDelete) await beforeDelete();
  const [savedDocs, logDocs] = await Promise.all([
    getDocs(savedCol(db, user.uid)),
    getDocs(logsCol(db, user.uid)),
  ]);
  const refs = [...savedDocs.docs, ...logDocs.docs].map((d) => d.ref);
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    for (const ref of refs.slice(i, i + 400)) b.delete(ref);
    await b.commit();
  }
  const b = writeBatch(db);
  b.delete(userDoc(db, user.uid));
  await b.commit();
  try {
    await deleteUser(user);
  } catch (error) {
    // An old guest session cannot sign in again to prove itself; its data is already gone,
    // so ending the session is all that is left (an empty sign-in record with no data remains).
    if (!user.isAnonymous || (error as { code?: string }).code !== 'auth/requires-recent-login')
      throw error;
    await signOut(required().auth);
  }
}
