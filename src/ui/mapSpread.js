// Where the guards of a group are drawn.

import B from '../data/balance.js';

const { patrol: PATROL } = B;
export const BODY = 2; // map units from the middle of a guard to the outside, without a long gun

/**
 * Where to draw the guards of a group so that they can be counted: on a ring that is wide enough for figures drawn
 * `larger`, and all of it within the walls. `still` is the group standing, which has each of them in their direction.
 */
export function spread(guards, still, larger, [left, top, width, height]) {
  const { length } = guards;
  const body = BODY * larger;
  if (length < 2) return guards.map(({ x, y }) => [x, y]);
  const closer = (length - 1) * PATROL.lag * PATROL.speed; // than on the ring, since some walk behind
  const ring = (2 * body + closer) / (2 * Math.sin(Math.PI / length));
  const spots = guards.map(({ x, y }, i) => {
    const [dx, dy] = [still.guards[i].x - still.x, still.guards[i].y - still.y];
    const more = ring / Math.hypot(dx, dy) - 1;
    return [x + dx * more, y + dy * more];
  });
  const [byX, byY] = [[left, width], [top, height]].map(([start, size], axis) => {
    const all = spots.map((spot) => spot[axis]);
    return Math.max(0, start + body - Math.min(...all)) - Math.max(0, Math.max(...all) + body - start - size);
  });
  return spots.map(([x, y]) => [x + byX, y + byY]);
}
