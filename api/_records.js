/* Domino Path — tester telemetry: checking an upload before it is stored.
   -----------------------------------------------------------------------------
   Shared by the Vercel function (api/telemetry.js) and the dev server's inbox
   (vite.config.js), so a record is accepted the same way in both. The record
   format is tools/playtest/TELEMETRY.md (schema 2). Files starting with "_" in
   api/ are not functions on Vercel. */

export const TESTER_KEY = 'domino-pond-test';
export const MAX_RECORDS = 50;            // per request
export const MAX_RECORD_BYTES = 600_000;  // a 9×9 pond with a long pointer trail is ~100 KB

const ID = /^[A-Za-z0-9_-]{6,64}$/;

/** Records from a request body, or an error string. */
export function acceptRecords(body, key) {
  if (key !== TESTER_KEY) return { error: 'bad key', status: 403 };
  let list = body;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch { return { error: 'not JSON', status: 400 }; } }
  if (!Array.isArray(list)) list = [list];
  if (!list.length || list.length > MAX_RECORDS) return { error: `send 1–${MAX_RECORDS} records`, status: 400 };
  const out = [];
  for (const r of list) {
    if (!r || r.schema !== 2) return { error: 'schema must be 2', status: 400 };
    if (!ID.test(String(r.id)) || !ID.test(String(r.device))) return { error: 'bad id or device', status: 400 };
    if (!r.board || !Array.isArray(r.taps)) return { error: 'missing board or taps', status: 400 };
    const text = JSON.stringify(r);
    if (text.length > MAX_RECORD_BYTES) return { error: 'record too large', status: 413 };
    // free and strict plays never share a folder; a pond whose mode was switched mid-way is 'mixed'
    const mode = r.mixed ? 'mixed' : r.mode === 'strict' ? 'strict' : 'free';
    out.push({ path: `telemetry/${mode}/${r.device}/${r.id}.json`, text });
  }
  return { records: out };
}
