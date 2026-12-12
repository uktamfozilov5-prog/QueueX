import { spawn } from 'node:child_process';
import process from 'node:process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const children = [
  spawn(npm, ['run', 'dev', '--prefix', 'backend'], { stdio: 'inherit', shell: true }),
  spawn(npm, ['run', 'dev', '--prefix', 'frontend'], { stdio: 'inherit', shell: true }),
];

function stopAll(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exitCode = code;
}

for (const child of children) {
  child.on('exit', (code) => {
    if (code !== null && code !== 0) stopAll(code);
  });
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
