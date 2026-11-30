/* Collects the testers' telemetry records into one file per mode for the replay.
   -----------------------------------------------------------------------------
   usage: node tools/playtest/fetch_logs.mjs [out.json]            from Vercel Blob
          node tools/playtest/fetch_logs.mjs --inbox [out.json]    from the dev inbox
          node tools/playtest/fetch_logs.mjs --files a.json b.json [--out out.json]
                                                                  from Export files

   Vercel Blob needs BLOB_READ_WRITE_TOKEN in the environment (Vercel dashboard →
   Storage → the Blob store → .env.local, or `vercel env pull`). Records are
   deduplicated by id, keeping the latest copy (a rating can arrive after the
   record). Free, strict and mixed plays sit in their own folders in the store
   (telemetry/<mode>/…); they are fetched together and kept apart by the
   replay and the report: written to separate files, tools/playtest/.data/
   logs_free.json, logs_strict.json and logs_mixed.json (or next to [out.json]). Format:
   tools/playtest/TELEMETRY.md. */

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : args.find((a) => a.endsWith('.json') && !args.includes('--files'));
const OUT_DIR = resolve(outArg ? dirname(resolve(outArg)) : resolve(HERE, '.data'));

const records = [];
if (args.includes('--inbox')) {
  const inbox = resolve(HERE, '.inbox');
  if (existsSync(inbox)) {
    // <free|strict|mixed>/<device>/<id>.json (older copies: <device>/<id>.json)
    const walk = (dir) => { for (const d of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, d.name); if (d.isDirectory()) walk(p); else if (d.name.endsWith('.json')) records.push(JSON.parse(readFileSync(p, 'utf8'))); } };
    walk(inbox);
  }
} else if (args.includes('--files')) {
  for (const f of args.slice(args.indexOf('--files') + 1).filter((a) => a.endsWith('.json') && a !== outArg)) {
    const got = JSON.parse(readFileSync(resolve(f), 'utf8'));
    records.push(...(Array.isArray(got) ? got : [got]));
  }
} else {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    console.error('Set BLOB_READ_WRITE_TOKEN (Vercel → Storage → your Blob store), or use --inbox / --files.');
    process.exit(2);
  }
  const { list } = await import('@vercel/blob');
  let cursor;
  do {
    const page = await list({ prefix: 'telemetry/', cursor, limit: 1000 });
    for (const b of page.blobs) {
      const r = await fetch(b.url, { cache: 'no-store' });
      if (r.ok) records.push(await r.json());
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

// one copy per id: the one that ended last, or that carries more answers
const best = new Map();
const weight = (r) => (r.end ?? 0) + (r.rating ? 1 : 0) + (r.guessed ? 1 : 0) + (r.stuckCell != null ? 1 : 0);
for (const r of records) if (r && r.schema === 2 && (!best.has(r.id) || weight(r) >= weight(best.get(r.id)))) best.set(r.id, r);
const out = [...best.values()].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
mkdirSync(OUT_DIR, { recursive: true });
// free and strict never share a file; a pond whose mode was switched mid-way is 'mixed'
const modeOf = (r) => (r.mixed ? 'mixed' : r.mode === 'strict' ? 'strict' : 'free');
for (const mode of ['free', 'strict', 'mixed']) {
  const part = out.filter((r) => modeOf(r) === mode);
  const file = resolve(OUT_DIR, `logs_${mode}.json`);
  writeFileSync(file, JSON.stringify(part));
  console.log(`${mode.padEnd(6)} ${String(part.length).padStart(5)} records from ${new Set(part.map((r) => r.player ?? r.device)).size} testers → ${file}`);
}
console.log(`(${records.length - out.length} duplicate uploads dropped)`);
