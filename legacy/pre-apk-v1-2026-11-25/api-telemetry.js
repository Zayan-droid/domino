/* Domino Path — tester telemetry endpoint (Vercel function).
   -----------------------------------------------------------------------------
   POST /api/telemetry, body: a schema-2 record or an array of them
   (tools/playtest/TELEMETRY.md), header x-tester-key. Each record is stored in
   Vercel Blob at telemetry/<free|strict|mixed>/<device>/<id>.json; sending the same id again
   replaces it (a rating or answer that came in later). Needs a Blob store
   connected to the project (env BLOB_READ_WRITE_TOKEN). Read the data back with
   tools/playtest/fetch_logs.mjs. */

import { put } from '@vercel/blob';
import { acceptRecords } from './_records.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST only' }); }
  const got = acceptRecords(req.body, req.headers['x-tester-key']);
  if (got.error) return res.status(got.status).json({ error: got.error });
  try {
    await Promise.all(got.records.map((r) => put(r.path, r.text, {
      access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true,
    })));
  } catch (err) {
    return res.status(500).json({ error: 'store failed', detail: String(err?.message ?? err) });
  }
  return res.status(200).json({ stored: got.records.length });
}
