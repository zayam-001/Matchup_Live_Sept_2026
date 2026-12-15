import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import legacy from '@vitejs/plugin-legacy';
import postcss from 'postcss';
import cascadeLayers from '@csstools/postcss-cascade-layers';
import presetEnv from 'postcss-preset-env';

// Venue LCD screens run old TV browsers (Samsung/LG built-ins are often Chrome 60-90). Tailwind v4
// puts every utility inside @layer and uses oklch/color-mix, which those browsers drop entirely, so
// the final CSS is flattened and downlevelled here, after Tailwind has generated it.
const OLD_TV = ['chrome >= 61', 'safari >= 12', 'firefox >= 78', 'samsung >= 9'];
const legacyCss = () => ({
    name: 'legacy-tv-css',
    apply: 'build' as const,
    async generateBundle(_: unknown, bundle: Record<string, any>) {
        for (const f of Object.values(bundle)) {
            if (f.type !== 'asset' || !f.fileName.endsWith('.css')) continue;
            const out = await postcss([cascadeLayers(), presetEnv({ browsers: OLD_TV, stage: 2, features: { 'cascade-layers': false } })])
                .process(String(f.source), { from: undefined });
            f.source = out.css;
        }
    },
});

export default defineConfig(() => {
    return {
      // Dev server on this machine only; set VITE_HOST=0.0.0.0 to test from a phone on the same Wi-Fi.
      server: {
        port: 3000,
        host: process.env.VITE_HOST || '127.0.0.1',
      },
      preview: {
        host: process.env.VITE_HOST || '127.0.0.1',
      },
      plugins: [
        react(),
        tailwindcss(),
        legacyCss(),
        // TV browsers without ES-module support get a transpiled, polyfilled nomodule bundle.
        legacy({ targets: ['chrome >= 47', 'samsung >= 4', 'safari >= 10', 'firefox >= 60'], modernPolyfills: true })
      ],
      build: { cssTarget: ['chrome61', 'safari12'] },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
