export interface RequestConfig {
    /**
     * Extra headers to send with the IIIF manifest request
     */
    headers?: Record<string, string>;
    /**
     * Whether to use credentials (cookies) for the request
     */
    withCredentials?: boolean;
}

/**
 * Makes the requests for image services' `info.json` and for tiles, in place of
 * the global `fetch`.
 */
export type ImageFetch = (url: string, init?: RequestInit) => Promise<Response>;
