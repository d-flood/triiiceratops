import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

import { cssTarget, lightningcss } from './src/packaging/cssTargets';
import dropLightDomOnly from './src/packaging/dropLightDomOnly';
import { sizeAttribution } from './src/packaging/sizeAttribution';
import { terserElementBuilds } from './src/packaging/terserElement';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../..');
let stylesheetLiteral: string | undefined;

function captureShadowStylesheet(onCapture: (css: string) => void): Plugin {
    return {
        name: 'triiiceratops:capture-shadow-stylesheet',
        apply: 'build',
        enforce: 'post',
        transform(code, id) {
            if (!/\/app\.css\?inline$/.test(id)) return null;
            const program = this.parse(code) as unknown as {
                body: {
                    type: string;
                    declaration?: { type: string; value?: unknown };
                }[];
            };
            const decl = program.body.find(
                (s) => s.type === 'ExportDefaultDeclaration',
            )?.declaration;
            if (decl?.type === 'Literal' && typeof decl.value === 'string') {
                onCapture(decl.value);
            }
            return null;
        },
    };
}

export default defineConfig({
    // Never copy demo dev-server static assets into the published dist.
    publicDir: false,
    plugins: [
        captureShadowStylesheet((literal) => {
            stylesheetLiteral = literal;
        }),
        sizeAttribution(repoRoot, () => stylesheetLiteral),
        terserElementBuilds('iife'),
    ],
    esbuild: {
        pure: ['console.log', 'console.debug'],
        drop: ['debugger'],
    },
    css: {
        postcss: { plugins: [dropLightDomOnly()] },
        lightningcss,
    },
    build: {
        target: 'es2022',
        minify: true,
        cssMinify: 'lightningcss',
        cssTarget,
        lib: {
            entry: resolve(__dirname, 'src/lib/custom-element.ts'),
            name: 'TriiiceratopsElement',
            formats: ['iife'],
            fileName: () => 'triiiceratops-element.iife.js',
        },
        rollupOptions: {
            output: {
                inlineDynamicImports: true,
                assetFileNames: 'triiiceratops-element.[ext]',
            },
        },
        outDir: 'dist',
        emptyOutDir: false,
        cssCodeSplit: false,
    },
});
