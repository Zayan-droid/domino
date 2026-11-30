# Every-patch banks (retired 2026-11-07)

The puzzle banks and the builder that made them, as they stood before the
one-route rebuild. Kept so the old build can be re-run and compared, never shipped.

## Why they were retired

On 2026-11-04 the win rule changed: reaching the flower by any legal route wins,
and patches the route skips may stay empty. These banks were built for the older
rule, "every patch must hold a hop", and every step of the builder assumed it:

- `solve()` proved exactly one way to fill **every** patch;
- `pins.mjs` chose locked pads so that "all pins joined" meant "every patch fed";
- the R1–R5 techniques in `grade.mjs` all started from "this patch must get its
  hop somewhere".

Under the shipped rule those ponds have shortcut wins. The first Super Hard pond
(9×9) has three winning routes: the intended 9 pads and two 7-pad shortcuts
(reproduced by `tools/test/route_acceptance.mjs` at the project root). Its
difficulty labels measured deductions the player is not required to make.

The replacement banks give every pond exactly one minimal route. See
`BANK_REBUILD_PROPOSAL_2026-11-06.md` at the project root.

## What is here

| Path | What |
|---|---|
| `src/bank.js` | the retired banks (2,443 ponds), as shipped up to 2026-11-06 |
| `tools/build_banks.mjs` | the old builder, unchanged |
| `tools/lib/*.mjs` | its board / generator / grader / pin-proof libraries |
| `tools/pool/p5–p8.json` | the graded every-patch pool it drew from |

The builder still runs from here and writes to this folder's `src/bank.js`:

    node legacy/every-patch-banks/tools/build_banks.mjs --verify
