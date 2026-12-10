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

export default defineConfig({
  plugins: [react(), mediapipeWasm],
  base: './',
  resolve: { dedupe: ['three'] },
  server: { host: 'localhost', port: 5178 },
  preview: { host: 'localhost', port: 5278 },
});
