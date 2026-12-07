import { catalog } from './catalog';

export type TFn = (
    key: string,
    params?: Record<string, string | number>,
) => string;

function interpolate(
    template: string,
    params?: Record<string, string | number>,
): string {
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in params ? String(params[name]) : match,
    );
}

/** English-catalog resolver used when no host locale service is present. */
export function defaultT(
    key: string,
    params?: Record<string, string | number>,
): string {
    const en = catalog.en ?? {};
    return interpolate(en[key] ?? key, params);
}
