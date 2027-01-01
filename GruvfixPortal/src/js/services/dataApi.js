/**
 * @file dataApi.js
 * @description Talks to the portal's own /api for every table read and write (analysis #80, Phase 2).
 * The server checks the gf_session login and role; the browser never holds a database key.
 */

/** Sends one request to the portal's /api. Resolves to the JSON answer (null for 204), or throws with
 *  the server's message and .status. */
export async function dataApi(method, path, payload) {
    const res = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: payload !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
        const err = new Error((data && data.error) || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
    }
    return data;
}

// Older page scripts check this flag before saving (they once checked the Supabase client); the data
// always goes through /api now, so it is always on.
window.dataApiOnline = true;
window.dataApi = dataApi;
