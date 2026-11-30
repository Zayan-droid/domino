"""Generate a big pool of verified levels, each graded for difficulty.

For every base board we emit several *variants* of the same region layout with
different anchor counts. Extra anchors are always cells of that board's unique
solution, so adding them can never create a second solution — it only makes the
board easier. That is what gives a continuous difficulty range to select from.

Every level carries a frog `start` and a flower `goal` sitting on the two
endpoints of the path that are furthest apart, and both are always anchors.
"""

import json
import os
import random
import sys
import time

from dominogen import (
    random_partition, solve, verify, grade, score_level,
    path_endpoints, path_branches, farthest_pair, pick_anchors,
)


def build_base(n, rng, min_size, max_size):
    """One region layout + its unique solution, with frog/flower endpoints."""
    regions = random_partition(n, rng, min_size, max_size)
    if regions is None:
        return None
    sols = solve(n, regions, (), limit=40)
    if not sols:
        return None
    solution = sorted(rng.choice(sols))

    ends = path_endpoints(n, solution)
    if len(ends) < 2:
        return None
    start, goal = farthest_pair(n, solution, ends)

    # frog + flower are anchors from the outset, then add whatever else
    # uniqueness demands
    anchors = [start, goal]
    if len(solve(n, regions, anchors, limit=2)) != 1:
        more = pick_anchors(n, regions, solution, rng, max_anchors=8)
        if more is None:
            return None
        anchors = sorted(set(anchors) | set(more))
        if len(solve(n, regions, anchors, limit=2)) != 1:
            return None

    final = solve(n, regions, anchors, limit=2)
    if len(final) != 1 or set(final[0]) != set(solution):
        return None
    ok, _ = verify(n, regions, solution)
    if not ok:
        return None
    return {"n": n, "regions": regions, "solution": solution,
            "anchors": sorted(anchors), "start": start, "goal": goal}


def variants(base, rng, extras=(0, 2, 4, 6, 8)):
    """Same board, progressively more pre-placed pads = progressively easier."""
    n = base["n"]
    regions = base["regions"]
    solution = base["solution"]
    branches = path_branches(n, solution)
    cap = max(2, len(solution) // 2)
    out = []
    seen = set()
    for k in extras:
        anchors = sorted(set(base["anchors"]))
        pool = [c for c in solution if c not in anchors]
        rng.shuffle(pool)
        anchors = sorted(set(anchors) | set(pool[:k]))
        if len(anchors) > cap:
            continue
        key = tuple(anchors)
        if key in seen:
            continue
        seen.add(key)
        sols = solve(n, regions, anchors, limit=2)
        if len(sols) != 1 or set(sols[0]) != set(solution):
            continue
        g = grade(n, regions, anchors, solution)
        if g is None:
            continue
        out.append({
            "n": n,
            "regions": [[list(c) for c in reg] for reg in regions],
            "anchors": [list(a) for a in anchors],
            "solution": [list(c) for c in solution],
            "start": list(base["start"]),
            "goal": list(base["goal"]),
            "forced_frac": round(g["forced_frac"], 3),
            "depth": g["depth"],
            "branches": branches,
            "score": score_level(n, regions, anchors, g, branches),
        })
    return out


def _key(p):
    """De-dup identity for a variant: its board layout plus its exact anchors."""
    sig = tuple(tuple(sorted(map(tuple, reg))) for reg in p["regions"])
    return (p["n"], sig, tuple(map(tuple, p["anchors"])))


def _save(pool, out_path):
    seen = {}
    for p in pool:
        seen[_key(p)] = p  # last write wins; dedups exact repeats across runs
    # Write via a temp file and replace, so an interrupted run (or a reader that
    # happens to look mid-save) can never see a half-written pool. The pool is
    # hours of compute and the only copy — a truncated file would lose all of it.
    tmp = out_path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(list(seen.values()), f)
    os.replace(tmp, out_path)
    return len(seen)


def main():
    n = int(sys.argv[1])
    budget = float(sys.argv[2])
    min_size = int(sys.argv[3])
    max_size = int(sys.argv[4])
    seed = int(sys.argv[5])
    out_path = sys.argv[6]
    append = len(sys.argv) > 7 and sys.argv[7] == "append"

    rng = random.Random(seed)
    pool = []
    if append:
        try:
            pool = json.load(open(out_path))
            print("appending to %d existing" % len(pool))
        except FileNotFoundError:
            pass
    t0 = time.time()
    tries = 0
    while time.time() - t0 < budget:
        tries += 1
        base = build_base(n, rng, min_size, max_size)
        if base is None:
            continue
        pool.extend(variants(base, rng))
        if tries % 5 == 0:
            _save(pool, out_path)
    kept = _save(pool, out_path)
    scores = sorted(round(p["score"]) for p in pool)
    print("n=%d pool=%d (deduped %d) from %d bases in %.0fs | score range %s..%s"
          % (n, len(pool), kept, tries, time.time() - t0,
             scores[0] if scores else "-", scores[-1] if scores else "-"))


if __name__ == "__main__":
    main()
