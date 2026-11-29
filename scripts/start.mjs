import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const windows = process.platform === 'win32';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const task = process.argv[2] || 'bootRun';
if (!['bootRun', 'build', 'clean'].includes(task)) throw new Error('Unsupported Gradle task');
const args = [
  '--gradle-user-home',
  process.env.GRADLE_USER_HOME || join(process.env.USERPROFILE || homedir(), '.gradle'),
  task,
];
const child = spawn(
  windows ? 'cmd.exe' : 'sh',
  // An explicit .\ path: cmd.exe skips the current folder when
  // NoDefaultCurrentDirectoryInExePath is set, so a bare "gradlew.bat" is not found.
  windows ? ['/d', '/c', '.\\gradlew.bat', ...args] : ['./gradlew', ...args],
  {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, HOST: process.env.HOST || '127.0.0.1' },
  },
);
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
