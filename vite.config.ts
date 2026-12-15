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
// clamp()/min()/max() need Chrome 79 and container units (cqw/cqh) Chrome 105, so every declaration
// using them gets a plain fallback declared just before it; newer browsers still use the original.
const MATH = /(^|[^a-z-])(clamp|min|max)\(/i;
const splitArgs = (s: string) => { const out: string[] = []; let d = 0, cur = '';
    for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; }
    out.push(cur.trim()); return out; };
const pick = (args: string[]) => args.find(a => /v(w|h|min|max)\b/.test(a)) || args[0];
export const mathFallback = (v: string): string => {
    let out = v.replace(/(-?[\d.]+)cq(w|h|min|max)\b/g, (_, n, u) => n + (u === 'w' || u === 'h' ? 'v' + u : 'v' + u));
    for (let guard = 0; guard < 20; guard++) {
        const m = MATH.exec(out); if (!m) break;
        const start = m.index + m[1].length, open = start + m[2].length; let d = 0, end = open;
        for (; end < out.length; end++) { if (out[end] === '(') d++; if (out[end] === ')' && --d === 0) break; }
        const args = splitArgs(out.slice(open + 1, end));
        const rep = m[2].toLowerCase() === 'clamp' ? (args[1] || args[0]) : pick(args);
        out = out.slice(0, start) + rep + out.slice(end + 1);
    }
    return out;
};
const mathFallbacks = { postcssPlugin: 'tv-math-fallbacks', Declaration(decl: any) {
    if (decl.prop.startsWith('--') || decl.__fb) return;
    if (!MATH.test(decl.value) && !/\dcq(w|h|min|max)\b/.test(decl.value)) return;
    const fb = mathFallback(decl.value);
    if (fb !== decl.value && !/(clamp|[^a-z-]min|[^a-z-]max)\(/.test(fb)) { const c = decl.clone({ value: fb }); c.__fb = true; decl.__fb = true; decl.before(c); }
} };
const legacyCss = () => ({
    name: 'legacy-tv-css',
    apply: 'build' as const,
    async generateBundle(_: unknown, bundle: Record<string, any>) {
        for (const f of Object.values(bundle)) {
            if (f.type !== 'asset' || !f.fileName.endsWith('.css')) continue;
            const out = await postcss([cascadeLayers(), presetEnv({ browsers: OLD_TV, stage: 2, features: { 'cascade-layers': false } }), mathFallbacks])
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
