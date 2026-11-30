// Android/iOS: keep the sign-in in AsyncStorage so the user stays signed in after restarting.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FirebaseApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';

// Only the React Native build of firebase/auth has this export; the public types omit it.
const { getReactNativePersistence } = FirebaseAuth as unknown as {
  getReactNativePersistence: (storage: typeof AsyncStorage) => FirebaseAuth.Persistence;
};

export function createAuth(app: FirebaseApp) {
  try {
    return FirebaseAuth.initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch {
    // Already initialized (fast refresh during development).
    return FirebaseAuth.getAuth(app);
  }
}
