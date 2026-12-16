import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

import { cssTarget, lightningcss } from './src/packaging/cssTargets';
import dropLightDomOnly from './src/packaging/dropLightDomOnly';
import { terserElementBuilds } from './src/packaging/terserElement';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    publicDir: false,
    plugins: [terserElementBuilds('es')],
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
            entry: resolve(__dirname, 'src/lib/element.ts'),
            formats: ['es'],
            fileName: () => 'triiiceratops-element.js',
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
