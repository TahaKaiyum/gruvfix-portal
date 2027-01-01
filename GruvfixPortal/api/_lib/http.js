export function send(res, status, body) {
  res.status(status);
  res.setHeader('Cache-Control', 'no-store');
  if (body === undefined) return res.end();
  return res.json(body);
}

export function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

// Wraps a handler so unexpected errors return a plain message instead of a stack trace.
export function handler(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      // A 4xx is an expected answer (not logged in, not allowed, bad input); log only real failures.
      if (!err.status || err.status >= 500) console.error(err);
      send(res, err.status || 500, { error: err.status ? err.message : 'Something went wrong. Please try again.' });
    }
  };
}
