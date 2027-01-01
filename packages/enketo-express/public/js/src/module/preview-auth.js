/**
 * OC-30019: previews of forms on form-service's authenticated path. The user's
 * token comes from the parent window (Study Designer) and is only kept in memory.
 */

import settings from './settings';

const AUTH_PATH = '/form-service/api/auth/encrypted-versions/';
const TOKEN_TIMEOUT = 10 * 1000;

const parser = new DOMParser();

/**
 * @param {string} url
 * @return {boolean} whether the URL is on form-service's authenticated path and uses https
 */
export const isAuthPreviewUrl = (url) => {
    try {
        const { protocol, pathname } = new URL(url);

        return protocol === 'https:' && pathname.startsWith(AUTH_PATH);
    } catch (error) {
        return false;
    }
};

/**
 * Asks the parent window for the user's token.
 *
 * @param {Window} [parentWindow]
 * @param {number} [timeout] - in milliseconds
 * @return {Promise<string>} a Promise that rejects with status 401 if there is no token
 */
export const requestPreviewToken = (
    parentWindow = window.parent,
    timeout = TOKEN_TIMEOUT
) =>
    new Promise((resolve, reject) => {
        let timer;

        const onMessage = ({ source, data }) => {
            if (source === parentWindow && data?.type === 'oc-preview-token') {
                finish(data.token);
            }
        };

        const finish = (token) => {
            clearTimeout(timer);
            window.removeEventListener('message', onMessage);

            if (token) {
                resolve(token);
            } else {
                reject(
                    Object.assign(new Error('No preview token received'), {
                        status: 401,
                    })
                );
            }
        };

        if (parentWindow === window) {
            finish();

            return;
        }

        window.addEventListener('message', onMessage);
        timer = setTimeout(finish, timeout);
        // The request holds no secret, and the parent's origin is not known here.
        parentWindow.postMessage({ type: 'oc-preview-token-request' }, '*');
    });

/**
 * Browsers cannot add a token to e.g. `<img src>`, so this loads the form's
 * protected media up front and points the form to the loaded copies. The files
 * come through the Enketo server, because the gateway rejects cross-origin
 * requests that have an Authorization header.
 *
 * @template {{ form: string, model: string }} T
 * @param {T} transformed
 * @param {string} formUrl - the token is only used for files on the same host
 * @param {string} token
 * @return {Promise<T>}
 */
export const loadAuthMedia = async (transformed, formUrl, token) => {
    const { origin } = new URL(formUrl);
    const urls = new Set();

    [
        [transformed.form, 'text/html'],
        [transformed.model, 'text/xml'],
    ].forEach(([docStr, mimeType]) => {
        parser
            .parseFromString(docStr, mimeType)
            .querySelectorAll('[src], [href], [data-offline-src]')
            .forEach((el) => {
                ['src', 'href', 'data-offline-src']
                    .map((name) => el.getAttribute(name))
                    .filter((url) => url && isAuthPreviewUrl(url))
                    .filter((url) => new URL(url).origin === origin)
                    .forEach((url) => urls.add(url));
            });
    });

    const loaded = await Promise.all(
        [...urls].map(async (url) => {
            try {
                const response = await fetch(
                    `${
                        settings.basePath
                    }/media/preview?url=${encodeURIComponent(url)}`,
                    { headers: { Authorization: `Bearer ${token}` } }
                );

                if (!response.ok) {
                    throw new Error(`Status ${response.status}`);
                }

                return [url, URL.createObjectURL(await response.blob())];
            } catch (error) {
                // As without a token: the form still opens without this file.
                console.error('Failed to load preview media', url, error);

                return null;
            }
        })
    );

    // Longest first, because one URL can be the start of another.
    const replacements = loaded
        .filter((item) => item != null)
        .sort(([a], [b]) => b.length - a.length);
    const replaceAll = (docStr) =>
        replacements.reduce(
            (result, [url, blobUrl]) =>
                result
                    .split(url.replace(/&/g, '&amp;'))
                    .join(blobUrl)
                    .split(url)
                    .join(blobUrl),
            docStr
        );

    return {
        ...transformed,
        form: replaceAll(transformed.form),
        model: replaceAll(transformed.model),
    };
};
