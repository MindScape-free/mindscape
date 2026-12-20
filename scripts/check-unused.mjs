#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

// Keep the strict unused-code check as a CI gate.
const existing = process.env.NODE_OPTIONS || '';
const nodeOptions = existing.includes('--max-old-space-size') ? existing : `${existing} --max-old-space-size=4096`.trim();
const result = spawnSync('npx', ['--no-install', 'tsc', '-p', 'tsconfig.strict.json'], {
  cwd: process.cwd(),
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});
if (result.error) console.error('Could not run the unused-code check:', result.error.message);
if (result.status === 0) console.log('Unused code check passed.');
process.exit(result.status ?? 1);
