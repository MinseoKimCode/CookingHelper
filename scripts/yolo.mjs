import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
const directory = join(root, 'services', 'yolo');
const python = join(
  directory,
  '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
);
if (!existsSync(python)) {
  console.error('YOLO Python 환경이 없어요. docs/yolo-recognition.md의 최초 설치를 진행해주세요.');
  process.exit(1);
}
const args =
  process.argv[2] === 'test'
    ? ['-m', 'unittest', 'discover', '-v']
    : [
        '-m',
        'uvicorn',
        'app:app',
        '--host',
        process.env.YOLO_HOST || '127.0.0.1',
        '--port',
        process.env.YOLO_PORT || '8001',
      ];
const child = spawn(python, args, { cwd: directory, stdio: 'inherit', env: process.env });
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
