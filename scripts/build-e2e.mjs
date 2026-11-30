// Browser fixtures use local data and a local AI provider, independent of .env accounts.
import { spawnSync } from 'node:child_process';

const env = { ...process.env, EXPO_NO_DOTENV: '1' };
for (const key of Object.keys(env)) {
  if (key.startsWith('EXPO_PUBLIC_')) delete env[key];
}
for (const task of ['build:web', 'build:api']) {
  const result = spawnSync(
    process.platform === 'win32' ? 'cmd.exe' : 'npm',
    process.platform === 'win32' ? ['/d', '/c', 'npm.cmd', 'run', task] : ['run', task],
    { env, stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
