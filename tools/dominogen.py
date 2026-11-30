"""
Domino Path — level generator, solver and difficulty grader.

Rules being modelled (identical to the game):
  R1. every region contains exactly one domino = 2 orthogonally adjacent shaded cells
  R2. all shaded cells form a single orthogonally connected group
  R3. no 2x2 block of shaded cells anywhere

Everything the game ships is proven here: each level has exactly ONE solution
given its anchors, and the difficulty score is measured, not guessed.
"""

import random
import json
from collections import deque

DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def nbrs(cell, n):
    r, c = cell
    for dr, dc in DIRS:
        rr, cc = r + dr, c + dc
        if 0 <= rr < n and 0 <= cc < n:
            yield (rr, cc)


# ---------------------------------------------------------------- partitions

def random_partition(n, rng, min_size=2, max_size=6):
    """Carve the n x n grid into connected regions of size min_size..max_size."""
    owner = {}
    regions = []
    cells = [(r, c) for r in range(n) for c in range(n)]
    rng.shuffle(cells)

    for seed in cells:
        if seed in owner:
            continue
        target = rng.randint(min_size, max_size)
        reg = [seed]
        owner[seed] = len(regions)
        frontier = [x for x in nbrs(seed, n) if x not in owner]
        while len(reg) < target and frontier:
            pick = rng.choice(frontier)
            frontier.remove(pick)
            if pick in owner:
                continue
            owner[pick] = len(regions)
            reg.append(pick)
            frontier.extend(x for x in nbrs(pick, n) if x not in owner)
        regions.append(reg)

    # absorb undersized regions into a neighbour
    changed = True
    while changed:
        changed = False
        for i, reg in enumerate(regions):
            if reg and len(reg) < min_size:
                touching = {owner[x] for cell in reg for x in nbrs(cell, n)
                            if x in owner and owner[x] != i}
                touching = [j for j in touching if regions[j]]
                if not touching:
                    continue
                j = min(touching, key=lambda k: len(regions[k]))
                for cell in reg:
                    owner[cell] = j
                regions[j].extend(reg)
                regions[i] = []
                changed = True

    regions = [sorted(r) for r in regions if r]
    if sum(len(r) for r in regions) != n * n:
        return None
    for reg in regions:
        if len(reg) < 2 or not is_connected(set(reg), n):
            return None
    return regions


def is_connected(cells, n):
    if not cells:
        return True
    cells = set(cells)
    start = next(iter(cells))
    seen = {start}
    q = deque([start])
    while q:
        cur = q.popleft()
        for x in nbrs(cur, n):
            if x in cells and x not in seen:
                seen.add(x)
                q.append(x)
    return len(seen) == len(cells)


def components(cells, n):
    cells = set(cells)
    out = []
    while cells:
        start = cells.pop()
        comp = {start}
        q = deque([start])
        while q:
            cur = q.popleft()
            for x in nbrs(cur, n):
                if x in cells:
                    cells.discard(x)
                    comp.add(x)
                    q.append(x)
        out.append(comp)
    return out


# ------------------------------------------------------------------- solving

def region_dominoes(region, anchors):
    cells = set(region)
    out = []
    for (r, c) in region:
        for other in ((r + 1, c), (r, c + 1)):
            if other in cells:
                out.append(frozenset({(r, c), other}))
    fixed = [a for a in anchors if a in cells]
    if fixed:
        out = [d for d in out if all(a in d for a in fixed)]
    return out


def makes_2x2(shaded, added, n):
    for (r, c) in added:
        for r0 in (r - 1, r):
            for c0 in (c - 1, c):
                if r0 < 0 or c0 < 0 or r0 + 1 >= n or c0 + 1 >= n:
                    continue
                quad = ((r0, c0), (r0, c0 + 1), (r0 + 1, c0), (r0 + 1, c0 + 1))
                if all(q in shaded or q in added for q in quad):
                    return True
    return False


def _order_regions(regions, cands, n):
    """Walk regions in a spatially contiguous order — makes pruning bite early."""
    k = len(regions)
    idx = {}
    for i, reg in enumerate(regions):
        for cell in reg:
            idx[cell] = i
    adj = {i: set() for i in range(k)}
    for i, reg in enumerate(regions):
        for cell in reg:
            for x in nbrs(cell, n):
                j = idx[x]
                if j != i:
                    adj[i].add(j)

    start = min(range(k), key=lambda i: len(cands[i]))
    order = [start]
    seen = {start}
    while len(order) < k:
        pool = {j for i in order for j in adj[i] if j not in seen}
        if not pool:
            pool = {j for j in range(k) if j not in seen}
        nxt = min(pool, key=lambda j: (len(cands[j]), j))
        order.append(nxt)
        seen.add(nxt)
    return order


def solve(n, regions, anchors=(), limit=2):
    """Return up to `limit` full solutions as frozensets of shaded cells."""
    anchors = set(map(tuple, anchors))
    cands = [region_dominoes(reg, anchors) for reg in regions]
    if any(not c for c in cands):
        return []

    order = _order_regions(regions, cands, n)
    # cells still unassigned at each depth — used by the connectivity prune
    tail = [set() for _ in range(len(order) + 1)]
    for i in range(len(order) - 1, -1, -1):
        tail[i] = tail[i + 1] | set(regions[order[i]])

    sols = []

    def prune_conn(shaded, remaining, more_regions):
        for comp in components(shaded, n):
            touches = any(x in remaining for cell in comp for x in nbrs(cell, n))
            if not touches and more_regions:
                return False
        if not more_regions and len(components(shaded, n)) > 1:
            return False
        return True

    def rec(depth, shaded):
        if len(sols) >= limit:
            return
        if depth == len(order):
            sols.append(frozenset(shaded))
            return
        ri = order[depth]
        remaining = tail[depth + 1]
        more = depth + 1 < len(order)
        for d in cands[ri]:
            if makes_2x2(shaded, d, n):
                continue
            nxt = shaded | d
            if not prune_conn(nxt, remaining, more):
                continue
            rec(depth + 1, nxt)
            if len(sols) >= limit:
                return

    rec(0, frozenset())
    return sols


def verify(n, regions, shaded):
    """Independent re-check of all three rules on a candidate solution."""
    shaded = set(map(tuple, shaded))
    for reg in regions:
        inside = [c for c in reg if c in shaded]
        if len(inside) != 2:
            return False, "region has %d shaded" % len(inside)
        a, b = inside
        if abs(a[0] - b[0]) + abs(a[1] - b[1]) != 1:
            return False, "region pair not adjacent"
    if len(components(shaded, n)) != 1:
        return False, "path not connected"
    for r in range(n - 1):
        for c in range(n - 1):
            if all(q in shaded for q in ((r, c), (r, c + 1), (r + 1, c), (r + 1, c + 1))):
                return False, "2x2 at %d,%d" % (r, c)
    return True, "ok"


# ------------------------------------------------------------- brute force xcheck

def solve_naive(n, regions, anchors=(), limit=3):
    """No pruning at all — used only to confirm the fast solver agrees."""
    anchors = set(map(tuple, anchors))
    cands = [region_dominoes(reg, anchors) for reg in regions]
    sols = []

    def rec(i, shaded):
        if len(sols) >= limit:
            return
        if i == len(regions):
            ok, _ = verify(n, regions, shaded)
            if ok:
                sols.append(frozenset(shaded))
            return
        for d in cands[i]:
            rec(i + 1, shaded | d)

    rec(0, frozenset())
    return sols


# ------------------------------------------------------------------- grading

def _known_from(cands):
    """Cells forced shaded (in every candidate of their region) and all possible cells."""
    known = set()
    possible = set()
    for cl in cands:
        sets = [set(d) for d in cl]
        if sets:
            known |= set.intersection(*sets)
        for s in sets:
            possible |= s
    return known, possible


def propagate(n, regions, cands):
    """Sound constraint propagation — the deductions a careful human makes.
    Returns False on contradiction."""
    single = len(regions) == 1
    while True:
        changed = False
        if any(not cl for cl in cands):
            return False
        known, possible = _known_from(cands)

        # R3: a candidate may not complete a 2x2 with cells already forced shaded
        for i, cl in enumerate(cands):
            keep = [d for d in cl if not makes_2x2(known - set(d), d, n)]
            if len(keep) != len(cl):
                cands[i] = keep
                changed = True
                if not keep:
                    return False

        # R2 (local): every domino needs a possible link to some other region
        if not single:
            for i, cl in enumerate(cands):
                own = set(regions[i])
                keep = []
                for d in cl:
                    linked = any(x in possible and x not in own
                                 for cell in d for x in nbrs(cell, n))
                    if linked:
                        keep.append(d)
                if len(keep) != len(cl):
                    cands[i] = keep
                    changed = True
                    if not keep:
                        return False

        # R2 (global): the solution lives in one component of the possible-set,
        # and that component must be able to host every region
        known, possible = _known_from(cands)
        comps = components(possible, n)
        if len(comps) > 1:
            viable = [cp for cp in comps
                      if all(any(c in cp for c in regions[i] if c in possible)
                             for i in range(len(regions)))]
            if len(viable) == 0:
                return False
            if len(viable) == 1:
                host = viable[0]
                for i, cl in enumerate(cands):
                    keep = [d for d in cl if all(c in host for c in d)]
                    if len(keep) != len(cl):
                        cands[i] = keep
                        changed = True
                        if not keep:
                            return False
        if not changed:
            return True


def grade(n, regions, anchors, solution):
    """Measure how much of the board falls out by logic alone.

    returns dict with:
      forced_frac : share of regions pinned by plain propagation (depth 0)
      depth       : 0 = pure propagation, 1 = needs one-step lookahead, 2 = deeper
    """
    anchors = set(map(tuple, anchors))
    base = [region_dominoes(reg, anchors) for reg in regions]
    cands = [list(c) for c in base]
    if not propagate(n, regions, cands):
        return None
    solved0 = sum(1 for cl in cands if len(cl) == 1)
    forced_frac = solved0 / len(regions)
    if solved0 == len(regions):
        return {"forced_frac": 1.0, "depth": 0, "start_options": sum(len(c) for c in base)}

    # one-step lookahead: assume a candidate, propagate, drop it on contradiction
    work = [list(c) for c in cands]
    while True:
        changed = False
        for i in range(len(work)):
            if len(work[i]) <= 1:
                continue
            keep = []
            for d in work[i]:
                trial = [list(c) for c in work]
                trial[i] = [d]
                if propagate(n, regions, trial):
                    keep.append(d)
            if len(keep) != len(work[i]):
                work[i] = keep
                changed = True
                if not keep:
                    break
                propagate(n, regions, work)
        if not changed:
            break
    solved1 = sum(1 for cl in work if len(cl) == 1)
    depth = 1 if solved1 == len(regions) else 2
    return {"forced_frac": forced_frac, "depth": depth,
            "start_options": sum(len(c) for c in base)}


def score_level(n, regions, anchors, g, branches=0):
    """Single difficulty number. Higher = harder.

    Factors, in the player's terms:
      n            grid size — a bigger pond is more to scan
      regions      patches to satisfy (each needs its one 2-lily hop, so the
                   number of lilies to place is 2*regions - anchors)
      anchors      pre-placed lilies — every one is a free clue, so easier
      forced_frac  how much falls out by plain deduction (less => harder)
      depth        how deep a lookahead the solve needs
      branches     dead-end arms of the trail beyond the two frog/flower ends —
                   a forked, tangled route is harder to read and plan than a
                   single straight run
    """
    return round(
        n * 5.0
        + len(regions) * 1.2
        - len(anchors) * 6.0
        + (1.0 - g["forced_frac"]) * 26.0
        + g["depth"] * 11.0
        + branches * 2.5,
        2,
    )


# ---------------------------------------------------------------- generation

def pick_anchors(n, regions, solution, rng, max_anchors=8):
    """Add cells from `solution` as locked anchors until the board is unique.
    Greedy: each step takes the anchor that cuts the solution count the most."""
    anchors = []
    for _ in range(max_anchors):
        sols = solve(n, regions, anchors, limit=2)
        if len(sols) == 1:
            return anchors
        pool = [c for c in solution if c not in anchors]
        rng.shuffle(pool)
        best, best_count = None, None
        for cand in pool[:14]:
            cnt = len(solve(n, regions, anchors + [cand], limit=6))
            if cnt == 0:
                continue
            if best_count is None or cnt < best_count:
                best, best_count = cand, cnt
            if cnt == 1:
                break
        if best is None:
            return None
        anchors.append(best)
    return anchors if len(solve(n, regions, anchors, limit=2)) == 1 else None


def make_level(n, rng, min_size=2, max_size=6, max_anchors=8):
    regions = random_partition(n, rng, min_size, max_size)
    if regions is None:
        return None
    sols = solve(n, regions, (), limit=30)
    if not sols:
        return None
    solution = sorted(rng.choice(sols))
    anchors = [] if len(sols) == 1 else pick_anchors(n, regions, solution, rng, max_anchors)
    if anchors is None:
        return None
    final = solve(n, regions, anchors, limit=2)
    if len(final) != 1:
        return None
    solution = sorted(final[0])
    ok, why = verify(n, regions, solution)
    if not ok:
        return None
    g = grade(n, regions, anchors, solution)
    if g is None:
        return None
    return {
        "n": n,
        "regions": [[list(c) for c in reg] for reg in regions],
        "anchors": [list(a) for a in anchors],
        "solution": [list(c) for c in solution],
        "forced_frac": round(g["forced_frac"], 3),
        "depth": g["depth"],
        "score": score_level(n, regions, anchors, g),
    }


def path_endpoints(n, solution):
    """Cells with exactly one shaded neighbour — where the frog and flower sit."""
    s = set(map(tuple, solution))
    return [c for c in s if sum(1 for x in nbrs(c, n) if x in s) == 1]


def path_branches(n, solution):
    """How many dead-end arms the trail has beyond the two frog/flower ends.
    A single straight run has 0; every extra fork adds one."""
    return max(0, len(path_endpoints(n, solution)) - 2)


def farthest_pair(n, solution, ends):
    """The two endpoints furthest apart *along the path* — the real journey."""
    s = set(map(tuple, solution))
    best = None
    for a in ends:
        dist = {a: 0}
        q = deque([a])
        while q:
            cur = q.popleft()
            for x in nbrs(cur, n):
                if x in s and x not in dist:
                    dist[x] = dist[cur] + 1
                    q.append(x)
        for b in ends:
            if b != a and b in dist:
                if best is None or dist[b] > best[0]:
                    best = (dist[b], a, b)
    if best is None:
        pts = sorted(s)
        return pts[0], pts[-1]
    return best[1], best[2]


if __name__ == "__main__":
    rng = random.Random(7)
    lv = make_level(5, rng)
    print(json.dumps(lv, indent=1) if lv else "no level")
