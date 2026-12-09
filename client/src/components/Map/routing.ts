// Finding a way over the open squares of a room: A* round what stands in the way, the path pulled straight, the open square nearest to where someone should stand, and the
// squares round something (moved out of LocalMap.tsx on 2026-12-09, the user's go-ahead to split the giant files a piece at a time). The code is as it was; it needs nothing from
// the map. LocalMap.tsx imports what it uses from here.

// Walks over open squares, round what stands in the way and never across a corner, from one
// square to the nearest of the goals (A*, a diagonal step costing more than a straight one, so the
// way is the short one and not a zigzag). With `smooth` the path is then pulled straight: a stretch
// is walked in a line wherever a body a little under a square wide fits between open squares all
// along it (never over a square in `keep`, which has to be stepped on). The squares to step on,
// without the first; null if no way.
export function route(open: (x: number, y: number) => boolean, from: { x: number; y: number }, goals: { x: number; y: number }[], smooth?: { keep?: Set<string> }, step?: (a: { x: number; y: number }, b: { x: number; y: number }) => boolean): { x: number; y: number }[] | null {
  const key = (x: number, y: number) => `${x},${y}`;
  const wanted = new Set(goals.map((g) => key(g.x, g.y)));
  if (!goals.length) return null;
  const heuristic = (x: number, y: number) => {
    let best = Infinity;
    for (const g of goals) {
      const [dx, dy] = [Math.abs(g.x - x), Math.abs(g.y - y)];
      best = Math.min(best, Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy));
    }
    return best;
  };
  const cost = new Map<string, number>([[key(from.x, from.y), 0]]);
  const came = new Map<string, string | null>([[key(from.x, from.y), null]]);
  const closed = new Set<string>();
  const heap: { f: number; g: number; x: number; y: number }[] = [{ f: heuristic(from.x, from.y), g: 0, x: from.x, y: from.y }];
  const push = (n: { f: number; g: number; x: number; y: number }) => {
    heap.push(n);
    for (let i = heap.length - 1; i > 0;) {
      const up = (i - 1) >> 1;
      if (heap[up].f <= heap[i].f) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const at = pop();
    const k = key(at.x, at.y);
    if (closed.has(k)) continue;
    closed.add(k);
    if (wanted.has(k)) {
      const steps: { x: number; y: number }[] = [];
      for (let q: string | null = k; q && came.get(q); q = came.get(q)!) steps.unshift({ x: Number(q.split(",")[0]), y: Number(q.split(",")[1]) });
      return smooth ? straighten(open, from, steps, smooth.keep) : steps;
    }
    if (closed.size > 6000) break;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = at.x + dx;
      const y = at.y + dy;
      if ((!dx && !dy) || closed.has(key(x, y)) || !open(x, y)) continue;
      if (dx && dy && (!open(at.x + dx, at.y) || !open(at.x, at.y + dy))) continue;
      // (and only where a step may be taken: never from one flight of a switchback to the other but on its landing)
      if (step && (!step(at, { x, y }) || (dx && dy && (!step(at, { x: at.x + dx, y: at.y }) || !step(at, { x: at.x, y: at.y + dy }))))) continue;
      const g = at.g + (dx && dy ? Math.SQRT2 : 1);
      if (g >= (cost.get(key(x, y)) ?? Infinity)) continue;
      cost.set(key(x, y), g);
      came.set(key(x, y), k);
      push({ f: g + heuristic(x, y), g, x, y });
    }
  }
  return null;
}

// A body of this radius, in squares, walks the straight stretches of a path
const BODY = 0.34;
// Whether a body can walk the line between two squares: every sample along it, and the four
// corners of the body about it, are on open squares
function clear(open: (x: number, y: number) => boolean, a: { x: number; y: number }, b: { x: number; y: number }, keep?: Set<string>): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const samples = Math.max(1, Math.ceil(length / 0.1));
  for (let i = 0; i <= samples; i++) {
    const px = a.x + ((b.x - a.x) * i) / samples;
    const py = a.y + ((b.y - a.y) * i) / samples;
    if (keep && i > 0 && i < samples && keep.has(`${Math.round(px)},${Math.round(py)}`)) return false;
    for (const ox of [-BODY, BODY]) for (const oy of [-BODY, BODY]) if (!open(Math.round(px + ox), Math.round(py + oy))) return false;
  }
  return true;
}

// Pulls a path of squares straight: from each stop, on to the farthest square that can be walked
// to in a line. A step to the next square is always kept, so that a path the squares allow is
// never lost.
function straighten(open: (x: number, y: number) => boolean, from: { x: number; y: number }, steps: { x: number; y: number }[], keep?: Set<string>): { x: number; y: number }[] {
  const points = [from, ...steps];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < points.length - 1;) {
    let j = i + 1;
    for (let k = points.length - 1; k > i + 1; k--) if (clear(open, points[i], points[k], keep)) { j = k; break; }
    out.push(points[j]);
    i = j;
  }
  return out;
}

// The open square nearest to where someone should stand
export function nearestOpen(open: (x: number, y: number) => boolean, want: { x: number; y: number }): { x: number; y: number } {
  for (let ring = 0; ring < 60; ring++) {
    for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === ring && open(want.x + dx, want.y + dy)) return { x: want.x + dx, y: want.y + dy };
    }
  }
  return want;
}

// The squares round something standing on the given squares
export const aroundSquares = (x: number, y: number, w = 1, h = 1) => {
  const squares: { x: number; y: number }[] = [];
  for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) if (i < x || i >= x + w || j < y || j >= y + h) squares.push({ x: i, y: j });
  return squares;
};
