// Runs the API and the Vite dev client together: `npm run dev` from the project root.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const procs = [
  { name: 'api', cwd: path.join(root, 'server'), args: ['run', 'dev'] },
  { name: 'web', cwd: path.join(root, 'client'), args: ['run', 'dev'] },
];

const children = procs.map(({ name, cwd, args }) => {
  const child = spawn(npm, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const tag = name.padEnd(3);
  child.stdout.on('data', (d) => process.stdout.write(`[${tag}] ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`[${tag}] ${d}`));
  child.on('exit', (code) => console.log(`[${tag}] exited with ${code}`));
  return child;
});

const stop = () => {
  for (const c of children) c.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
