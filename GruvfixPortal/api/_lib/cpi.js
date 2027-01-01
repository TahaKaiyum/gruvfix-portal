// Calls CPI's Gruvfix integration API (issue #76 FR-06). The integration key is a server-only env var and
// never reaches a browser.
const TIMEOUT_MS = 20000; // CPI's Cloud Run can cold-start

function cpiConfig() {
  const base = (process.env.CPI_API_BASE_URL || '').replace(/\/+$/, '');
  const key = process.env.CPI_INTEGRATION_KEY;
  if (!base || !key) {
    throw Object.assign(new Error('CPI connection is not configured on this site.'), { status: 503 });
  }
  return { base, key };
}

export async function callCpi(method, path, payload) {
  const { base, key } = cpiConfig();
  let res;
  try {
    res = await fetch(`${base}/api/integrations/gruvfix${path}`, {
      method,
      headers: { 'X-Integration-Key': key, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('CPI request failed:', err.message);
    throw Object.assign(new Error('Could not reach CPI. Please try again in a moment.'), { status: 502 });
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  // A problem with our key or CPI's setup is ours to fix, not the user's: don't echo CPI's wording.
  if (res.status === 401 || res.status === 403 || res.status >= 500) {
    console.error(`CPI answered ${res.status} for ${method} ${path}`);
    throw Object.assign(new Error('CPI is not available right now. Please try again later.'), { status: 502 });
  }
  // 400 / 404 / 409 / 422: CPI's own message is meant for the user (e.g. "Status has changed in CPI, please refresh").
  throw Object.assign(new Error(data.error || `CPI refused the change (${res.status}).`), { status: res.status });
}

// The open Gruvfix lines, live from CPI.
export async function cpiLines() {
  const data = await callCpi('GET', '/orders');
  return Array.isArray(data.lines) ? data.lines : [];
}
