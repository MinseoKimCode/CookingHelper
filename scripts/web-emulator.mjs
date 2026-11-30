// Web app against local Firebase emulators, so sign-up and account sync can be tried without a
// Firebase project:  npx firebase-tools emulators:start --only auth,firestore --project demo-hankki
//                    node scripts/web-emulator.mjs
import { spawn } from 'node:child_process';

const env = {
  ...process.env,
  EXPO_PUBLIC_FIREBASE_API_KEY: 'demo-key',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo-hankki.firebaseapp.com',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'demo-hankki',
  EXPO_PUBLIC_FIREBASE_APP_ID: 'demo-app',
  EXPO_PUBLIC_FIREBASE_EMULATOR_HOST: '127.0.0.1',
};
const port = process.env.PORT || '8082';
const child = spawn('npx', ['expo', 'start', '--web', '--port', port], {
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.on('exit', (code) => (process.exitCode = code ?? 1));
