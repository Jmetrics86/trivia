import { getStorageMode, sendJson } from './_lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  return sendJson(res, 200, {
    ok: true,
    storage: getStorageMode(),
    timestamp: new Date().toISOString()
  });
}
