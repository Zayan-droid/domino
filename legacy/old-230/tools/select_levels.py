"""Select 230 levels from the graded pools and shape them into a difficulty wave.

The requested shape: difficulty rises to a HARD local maximum, then eases off to
give breathing room, then rises to another (higher) HARD maximum — repeated, with
an overall upward trend and one final PEAK.

We model that as a series of "stretches". Each stretch ramps from a low baseline
up to a HARD crest, and the next stretch restarts lower than that crest (the
breather) but higher than the previous baseline (the long climb). Grid size grows
across stretches so the world also visibly expands.

For each level slot we compute a target difficulty score, then pull from the pool
the unused board whose measured score is closest — constrained to that stretch's
allowed grid sizes. Every board in the pool is already proven unique + rule-valid,
so selection can only ever pick sound levels.

Difficulty is re-evaluated here from scratch (see `recompute_scores`) so the whole
set — old boards and newly generated ones alike — is graded on one consistent
model, now including the trail's branch count.
"""

import json

from dominogen import score_level, path_branches

# ---- the stretches: (name, count, baseline, crest, grid sizes, crest label) --
# counts sum to 230; crests climb; grids grow 5 -> 8. Eighteen local maxima, the
# last one the PEAK. Crests are capped near ~88 — that is where the pool's supply
# of genuinely-hard distinct boards actually reaches — so aiming higher would just
# starve the top slots. The wave stays a gradual rising sawtooth within what the
# pool can honestly deliver.
#
# This table is the 10-stretch wave resampled to 18 stretches: same endpoints
# (baseline -6 -> 68, crest 24 -> 88), same decelerating climb as the crests crowd
# the ceiling, same grid growth, and the same ~13-pond rhythm between crests. The
# ten original arcs keep their order; eight new ones are interleaved between them.
STRETCHES = [
    ("Still shallows",   12,  -6,  24, (5,),   "HARD"),
    ("Reed margins",     13,   1,  30, (5,),   "HARD"),
    ("Duckweed drift",   13,   9,  37, (5,),   "HARD"),
    ("Lily flats",       13,  15,  42, (5, 6), "HARD"),
    ("Willow shade",     13,  21,  47, (5, 6), "HARD"),
    ("Open water",       13,  27,  51, (6,),   "HARD"),
    ("Tangled reeds",    13,  32,  55, (6,),   "HARD"),
    ("Heron's crossing", 13,  37,  60, (6, 7), "HARD"),
    ("Slack water",      13,  42,  63, (6, 7), "HARD"),
    ("Deep channels",    13,  46,  67, (7,),   "HARD"),
    ("The narrows",      13,  50,  70, (7,),   "HARD"),
    ("Otter runs",       13,  53,  73, (7,),   "HARD"),
    ("Peat shallows",    13,  56,  76, (7,),   "HARD"),
    ("Backwaters",       13,  59,  78, (7, 8), "HARD"),
    ("Drowned meadow",   13,  62,  81, (7, 8), "HARD"),
    ("Sunken hollows",   12,  64,  84, (7, 8), "HARD"),
    ("The cold deep",    12,  66,  86, (7, 8), "HARD"),
    ("The source",       12,  68,  88, (7, 8), "PEAK"),
]

ARC_BLURB = {
    "Still shallows": "learn the ropes",
    "Reed margins": "the water opens up",
    "Duckweed drift": "pads within easy reach",
    "Lily flats": "find the long line",
    "Willow shade": "the pond starts to think",
    "Open water": "no more hand-holding",
    "Tangled reeds": "the trail starts to fork",
    "Heron's crossing": "pick the line and commit",
    "Slack water": "nothing moves until you do",
    "Deep channels": "big boards, longer routes",
    "The narrows": "every pad has to be earned",
    "Otter runs": "the route doubles back",
    "Peat shallows": "dark water, clear logic",
    "Backwaters": "read the whole pond",
    "Drowned meadow": "every patch argues",
    "Sunken hollows": "deep deduction",
    "The cold deep": "no easy pads left",
    "The source": "everything you know",
}


def load_pool():
    pool = []
    for f in ("pool/p5.json", "pool/p6.json", "pool/p7.json", "pool/p8.json"):
        try:
            pool.extend(json.load(open(f)))
        except FileNotFoundError:
            pass
    return pool


def recompute_scores(pool):
    """Re-grade every board on the current difficulty model (with branches), so
    old and newly generated boards are all measured on the same scale."""
    for lv in pool:
        n = lv["n"]
        regions = [[tuple(c) for c in reg] for reg in lv["regions"]]
        anchors = [tuple(a) for a in lv["anchors"]]
        br = lv.get("branches")
        if br is None:
            br = path_branches(n, [tuple(c) for c in lv["solution"]])
            lv["branches"] = br
        g = {"forced_frac": lv["forced_frac"], "depth": lv["depth"]}
        lv["score"] = score_level(n, regions, anchors, g, br)


def signature(lv):
    """Identify the underlying board (ignoring anchor count) so we don't ship
    two levels that are the same layout with different pre-placed pads."""
    return (lv["n"], tuple(tuple(sorted(map(tuple, reg))) for reg in lv["regions"]))


def target_curve():
    """Emit one slot per level, shaped as the rising sawtooth."""
    slots = []
    for si, (name, count, base, crest, grids, label) in enumerate(STRETCHES):
        for j in range(count):
            t = j / (count - 1) if count > 1 else 1.0
            # bias the climb so most of the stretch is gentle, crest is a spike
            shaped = t ** 1.7
            score = base + (crest - base) * shaped
            is_crest = (j == count - 1)
            slots.append({
                "stretch": si, "name": name, "score": score,
                "grids": grids, "crest": is_crest,
                "label": label if is_crest else None,
            })
    return slots


def pick(slots, pool):
    used_sig = set()
    used_id = set()
    chosen = [None] * len(slots)
    by_n = {}
    for k, lv in enumerate(pool):
        by_n.setdefault(lv["n"], []).append(k)

    # Fill the HARDEST-target slots first (the PEAK before all). Hard boards are
    # scarce and easy boards are abundant, so letting easy slots pick first would
    # let them eat the few hard boards and starve the crests. Hard-first ordering
    # guarantees every crest gets a board near its target; the easy slots then
    # pick from the plentiful low end. Results are reassembled in slot order.
    order = sorted(range(len(slots)),
                   key=lambda i: (slots[i]["label"] == "PEAK", slots[i]["score"]),
                   reverse=True)

    for i in order:
        slot = slots[i]
        best = None
        best_cost = None
        final_peak = slot["label"] == "PEAK"
        for n in slot["grids"]:
            for k in by_n.get(n, ()):
                if k in used_id:
                    continue
                lv = pool[k]
                if signature(lv) in used_sig:
                    continue
                if final_peak:
                    # the last pond is the grand finale: the biggest, hardest
                    # board there is. The heavy grid weight makes an 8x8 win the
                    # finale even against a marginally-higher-scoring 7x7.
                    cost = -(lv["score"] + n * 8)
                else:
                    cost = abs(lv["score"] - slot["score"])
                    # whenever a stretch spans two grid sizes, gently prefer the
                    # larger one so the pond visibly grows as the world does — and
                    # so the late (7,8) stretches actually surface 8x8 boards.
                    # Crests are exempt: they are what defines the wave, and a 3
                    # point discount is enough to drag one off its target onto a
                    # nearby bigger board — which flattened the late crests and
                    # once even sent one backwards below the previous crest.
                    if (not slot["crest"]
                            and len(slot["grids"]) > 1
                            and n == max(slot["grids"])):
                        cost -= 3
                if best_cost is None or cost < best_cost:
                    best_cost, best = cost, k
        if best is None:
            # fall back: any unused board closest in score
            for k, lv in enumerate(pool):
                if k in used_id or signature(lv) in used_sig:
                    continue
                cost = abs(lv["score"] - slot["score"])
                if best_cost is None or cost < best_cost:
                    best_cost, best = cost, k
        lv = pool[best]
        used_id.add(best)
        used_sig.add(signature(lv))
        chosen[i] = (slot, lv)
    return chosen


def main():
    pool = load_pool()
    recompute_scores(pool)
    print("pool size:", len(pool),
          "| sizes:", {n: sum(1 for p in pool if p["n"] == n) for n in (5, 6, 7, 8)})
    # distinct boards available per grid — the real ceiling on how many we can use
    distinct = {}
    for n in (5, 6, 7, 8):
        distinct[n] = len({signature(p) for p in pool if p["n"] == n})
    print("distinct boards:", distinct)

    slots = target_curve()
    print("total slots:", len(slots))
    chosen = pick(slots, pool)

    levels = []
    arcs = []
    arc_seen = {}
    for slot, lv in chosen:
        if slot["stretch"] not in arc_seen:
            arc_seen[slot["stretch"]] = len(arcs)
            arcs.append({"name": slot["name"], "blurb": ARC_BLURB[slot["name"]]})
        levels.append({
            "arc": arc_seen[slot["stretch"]],
            "n": lv["n"],
            "regions": lv["regions"],
            "anchors": lv["anchors"],
            "solution": lv["solution"],
            "start": lv["start"],
            "goal": lv["goal"],
            "tier": slot["label"],
            "score": lv["score"],
            "branches": lv.get("branches", 0),
            "target": round(slot["score"], 1),
        })

    with open("selected.json", "w") as f:
        json.dump({"arcs": arcs, "levels": levels}, f)

    # report the realised curve
    print("\n slot  arc            grid  pads target actual tier  trend")
    prev = None
    used_by_n = {5: 0, 6: 0, 7: 0, 8: 0}
    for i, l in enumerate(levels):
        used_by_n[l["n"]] += 1
        arrow = ""
        if prev is not None:
            arrow = "up  " if l["score"] > prev else ("DOWN" if l["score"] < prev else "-   ")
        prev = l["score"]
        pads = len(l["regions"]) * 2
        print("  %3d  %-14s %dx%d  %3d  %5.1f  %5.1f  %-4s %s"
              % (i + 1, arcs[l["arc"]]["name"], l["n"], l["n"], pads,
                 l["target"], l["score"], l["tier"] or "", arrow))
    print("\ngrid usage:", used_by_n, " (must be <= distinct available)")
    crests = [l["score"] for l in levels if l["tier"]]
    print("crest scores:", [round(c) for c in crests])


if __name__ == "__main__":
    main()
