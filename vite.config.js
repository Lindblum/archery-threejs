import { execSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// MediaPipe's face landmarker (Controls → Eye Aim) loads its WebAssembly at run time from a
// folder: served here as mediapipe/, from the package itself, in development and in the build,
// so the files are never copied by hand and always match the installed version.
const WASM_DIR = fileURLToPath(new URL('./node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url));
const mediapipeWasm = {
  name: 'mediapipe-wasm',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const m = req.url?.match(/\/mediapipe\/([\w.-]+)$/);
      if (!m) return next();
      try {
        const body = readFileSync(WASM_DIR + m[1]);
        res.setHeader('Content-Type', m[1].endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        res.end(body);
      } catch {
        next();
      }
    });
  },
  generateBundle() {
    for (const file of readdirSync(WASM_DIR)) {
      this.emitFile({ type: 'asset', fileName: `mediapipe/${file}`, source: readFileSync(WASM_DIR + file) });
    }
  },
};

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
