// Web: Firebase keeps the sign-in in the browser's IndexedDB/localStorage.
import type { FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

export const createAuth = (app: FirebaseApp) => getAuth(app);
