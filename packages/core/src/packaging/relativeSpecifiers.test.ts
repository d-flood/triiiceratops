import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    EXCLUDED_DIR_NAMES,
    EXCLUDED_DIRS,
    isPackageExcluded,
} from './pruneDist';

const LIB = resolve(__dirname, '..', 'lib');
const SPECIFIER =
    /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.\.?\/[^'"\n]*)['"]/g;
const EXPLICIT = /\.(js|svelte|json|css)(\?[\w&=]*)?$/;
const COMMENTS = /\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g;
const TOP_EXCLUDED = new Set<string>(EXCLUDED_DIRS);
const ANY_EXCLUDED = new Set<string>(EXCLUDED_DIR_NAMES);

function shippedSources(dir: string, top = true): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            const excluded =
                (top && TOP_EXCLUDED.has(entry.name)) ||
                ANY_EXCLUDED.has(entry.name);
            return excluded ? [] : shippedSources(full, false);
        }
        return /\.(ts|svelte)$/.test(entry.name) &&
            !isPackageExcluded(entry.name)
            ? [full]
            : [];
    });
}

describe('published source', () => {
    // svelte-package copies specifiers verbatim, and Node's ESM loader resolves no extensionless relative import.
    it('names the file extension in every relative import', () => {
        const bare: string[] = [];
        for (const file of shippedSources(LIB)) {
            const code = readFileSync(file, 'utf8').replace(COMMENTS, (c) =>
                c.replace(/[^\n]/g, ' '),
            );
            for (const [, spec] of code.matchAll(SPECIFIER)) {
                if (!EXPLICIT.test(spec))
                    bare.push(`${relative(LIB, file)}: ${spec}`);
            }
        }
        expect(bare).toEqual([]);
    });
});
