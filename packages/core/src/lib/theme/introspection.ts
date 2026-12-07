import type { ThemeConfig } from './types.js';
import { CSS_VAR_MAP } from './cssVarMap.js';

export function getThemeCssVariables(): string[] {
    return Object.values(CSS_VAR_MAP)
        .map((token) => token.cssVar)
        .filter((cssVar) => cssVar !== 'color-scheme');
}

export function getThemePropertyNames(): (keyof ThemeConfig)[] {
    return Object.keys(CSS_VAR_MAP) as (keyof ThemeConfig)[];
}
