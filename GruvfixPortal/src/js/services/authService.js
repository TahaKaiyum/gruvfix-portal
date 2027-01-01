/**
 * @file authService.js
 * @description Talks to the portal's server functions for login, session and user management
 * (spec_cpi_orders_and_secure_login.md, FR-03/FR-04). Passwords are checked on the server against their
 * bcrypt hash; the browser never downloads the users table or any password.
 */

async function request(method, path, payload) {
    const res = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: payload ? { 'Content-Type': 'application/json' } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
        const err = new Error((data && data.error) || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
    }
    return data;
}

export const authService = {
    /** Signs in. Resolves to the user ({ empid, name, email, role, active }) or throws with the server's message. */
    async login(username, password, role) {
        const data = await request('POST', '/api/login', { username, password, role });
        return data.user;
    },

    async logout() {
        try { await request('POST', '/api/logout'); } catch { /* the local session is cleared either way */ }
    },

    /**
     * Checks the session with the server on page load.
     * @returns {Promise<Object|null|undefined>} the user, null when the session is invalid or the account
     * is deactivated, or undefined when the server could not be reached (keeps the existing offline fallback).
     */
    async currentUser() {
        try {
            const data = await request('GET', '/api/me');
            return data.user;
        } catch (err) {
            if (err.status === 401) return null;
            console.warn("Could not reach the server to check the session. Using the cached session.");
            return undefined;
        }
    },

    /** Users visible to the current login (no passwords). Not logged in: active employees' ID and name only. */
    async listUsers() {
        return request('GET', '/api/users');
    },

    /** Admin only. password may be empty when editing, to keep the current one. */
    async saveUser(userObj) {
        return request('POST', '/api/users', userObj);
    },

    /** Admin only. */
    async deleteUser(empid) {
        return request('DELETE', `/api/users?empid=${encodeURIComponent(empid)}`);
    },
};
