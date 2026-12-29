// Where the window goes that a container opens in, on the map. In pixels of the canvas, and without any
// page, so that it can be tested by itself. Boxes are [left, top, right, bottom].

const MARGIN = 2; // to the edge of the map
const GAP = 4; // to what it must not cover

// What a covered square pixel costs, and a pixel of distance: `near` where the line to it can get long. There it
// also costs something for each of the others that the line crosses. The room is what the player looks at, and guards
// are what may happen there.
const COST = { keep: 1000, room: 1, guards: 4, others: 1.5, rest: 0.01, away: 1, near: 30, crossed: 2500 };

const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const sum = (boxes, box) => boxes.reduce((total, other) => total + shared(box, other), 0);

const inside = (at, length, room) => Math.round(Math.max(MARGIN, Math.min(at, room - length - MARGIN)));

/** Whether the line between two points goes over a box. */
function crosses([ax, ay], [bx, by], [left, top, right, bottom]) {
  let [from, to] = [0, 1];
  for (const [at, way, min, max] of [[ax, bx - ax, left, right], [ay, by - ay, top, bottom]]) {
    if (Math.abs(way) < 1e-9) {
      if (at < min || at > max) return false;
      continue;
    }
    const ends = [(min - at) / way, (max - at) / way].sort((a, b) => a - b);
    [from, to] = [Math.max(from, ends[0]), Math.min(to, ends[1])];
  }
  return from < to;
}

/** Places along one axis where covering something begins or ends. The best place is always at one of these. */
function stops(boxes, axis, length, most, room) {
  const wanted = boxes.flatMap((box) => [box[axis] - length - GAP, box[axis] - most - GAP, box[axis + 2] + GAP]);
  const last = room - most - MARGIN;
  return [...new Set([MARGIN, last, ...wanted].map((at) => Math.round(Math.max(0, Math.min(at, last)))))];
}

/**
 * The [left, top] of a window of this `size` on a `canvas`, both [width, height]. It is over none of the `keep`
 * boxes, the first of which it belongs to. Then it covers as little as it can: of the `room`, the `guards` in it and
 * the `others`, then of the `rest`, such as the other rooms. Last, it is close to what it belongs to.
 * `most` is the size it can still grow to, down and to the right. With `isNear`, being close counts far more.
 */
export function placeWindow({ canvas, size: [wide, tall], most = [wide, tall], keep, room, guards = [], others = [], rest = [], isNear = false }) {
  const things = [...keep, room, ...guards, ...others, ...rest];
  const [mx, my] = [(keep[0][0] + keep[0][2]) / 2, (keep[0][1] + keep[0][3]) / 2];
  const grown = keep.map(([left, top, right, bottom]) => [left - 1, top - 1, right + 1, bottom + 1]);
  // The best places can also be right beside it.
  const besides = isNear ? [[mx - wide / 2, my - tall / 2, mx + wide / 2, my + tall / 2]] : [];
  /** What it costs to be this far off. */
  const reach = (box) => {
    if (!isNear) return 0;
    const end = nearest(box, [mx, my]);
    return COST.near * Math.hypot(end[0] - mx, end[1] - my) + COST.crossed * others.filter((other) => crosses([mx, my], end, other)).length;
  };
  let best = null;
  let least = Infinity;
  for (const left of [...stops(things, 0, wide, most[0], canvas[0]), ...besides.map(([at]) => inside(at, most[0], canvas[0]))]) {
    for (const top of [...stops(things, 1, tall, most[1], canvas[1]), ...besides.map(([, at]) => inside(at, most[1], canvas[1]))]) {
      const box = [left, top, left + wide, top + tall];
      const away = Math.hypot(left + wide / 2 - mx, top + tall / 2 - my);
      const cost = COST.keep * sum(grown, [left, top, left + most[0], top + most[1]]) + COST.room * shared(room, box)
        + COST.guards * sum(guards, box) + COST.others * sum(others, box) + COST.rest * sum(rest, box) + COST.away * away + reach(box);
      if (cost < least) [best, least] = [[left, top], cost];
    }
  }
  return best;
}

/** The point on a box's edge that is nearest to a point, for the line between them. */
export const nearest = ([left, top, right, bottom], [x, y]) => [Math.min(right, Math.max(left, x)), Math.min(bottom, Math.max(top, y))];
