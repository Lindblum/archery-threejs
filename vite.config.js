import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { mediapipeWasm } from './src/eye/mediapipeWasm.js';

// Options → About's Version (src/about.js): package.json's, the commit and the day it was built; in
// development no commit (the page is whatever the files are now).
function buildInfo(command) {
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  let commit = null;
  if (command === 'build') {
    try {
      commit = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      commit = 'no commit'; // (built outside git)
    }
  }
  return { version, commit, date: new Date().toISOString().slice(0, 10) };
}

export default defineConfig(({ command }) => ({
  define: { __BUILD__: JSON.stringify(buildInfo(command)) },
  plugins: [react(), mediapipeWasm],
  base: './',
  resolve: { dedupe: ['three'] },
  server: { host: 'localhost', port: 5178 },
  preview: { host: 'localhost', port: 5278 },
}));
