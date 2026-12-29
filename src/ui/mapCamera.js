// Where the camera of the map looks. While the runner is in a room, the whole room is in view. All of the map
// is, where the screen is large enough to read it. Otherwise a strip of the canvas is kept for the small map,
// so that it never lies over anything.

import { MAPS } from '../data/maps.js';
import { pathLength, pathPoint } from '../sim/world.js';

const LEAST_WHOLE = 4.5; // pixels per map unit under which the whole map is too small to read
const LEAST_GLANCE = 2.2; // the same for the first look at it, from the exit
const EDGE = 4; // map units around the whole map
const PAD = 10; // pixels around a room, more than the picture shakes
const EXIT = 8; // map units around the exit that count as being there
const STRIP = { height: [44, 84], width: [104, 150] }; // pixels, least and most
const WORTH = 0.72; // the share of its size that a room must keep beside the strip
const GLIDE = 380; // ms
const FIGURES = 5.2; // pixels per map unit that figures are drawn with at least, even where the ground is smaller
const MOST_LARGER = 2.2; // times
const AWAY = 400; // ms without a picture after which there is nothing to glide from

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** The room a point is in, as { key, rect }, or null between rooms. The camera shows all of it. */
export function roomAt({ map }, [px, py]) {
  const { areas } = MAPS[map];
  const key = areas.findIndex(({ rect: [x, y, w, h] }) => px >= x && px <= x + w && py >= y && py <= y + h);
  return key === -1 ? null : { key, rect: areas[key].rect };
}

/** Where the runner is going, or null while they stand still for something else. */
function goalOf({ target, containers, map }) {
  const box = containers.find(({ id }) => id === target);
  if (box) return [box.x, box.y];
  return target === 'exit' ? MAPS[map].exit : null;
}

/** The first room on the way from here, or null if there is none before the exit. */
function roomAhead(run, from, goal) {
  const length = pathLength(from, goal);
  for (let gone = 0; gone < length; gone += 1) {
    const room = roomAt(run, pathPoint(from, goal, gone));
    if (room) return room;
  }
  return roomAt(run, goal);
}

/** The largest room, as [width, height]. */
const largest = ({ areas }) => [2, 3].map((side) => Math.max(...areas.map(({ rect }) => rect[side])));

/**
 * How the canvas is used: `port` is the part that shows the map and `hud` the strip for the small map, or null,
 * both as [left, top, right, bottom]. It only depends on the size, so that nothing moves during a run.
 */
export function frameFor(map, width, height) {
  const all = [0, 0, width, height];
  const isWhole = Math.min(width / (map.w + 2 * EDGE), height / (map.h + 2 * EDGE)) >= LEAST_WHOLE;
  if (isWhole) return { port: all, hud: null, isWhole };
  const [w, h] = largest(map);
  const scale = (wide, tall) => Math.min((wide - 2 * PAD) / w, (tall - 2 * PAD) / h);
  const below = scale(width, height - STRIP.height[0]);
  const beside = scale(width - STRIP.width[0], height);
  if (Math.max(below, beside) < WORTH * scale(width, height)) return { port: all, hud: null, isWhole };
  if (below >= beside) {
    const top = height - clamp(height - 2 * PAD - h * scale(width, Infinity), ...STRIP.height);
    return { port: [0, 0, width, top], hud: [0, top, width, height], isWhole };
  }
  const left = clamp(width - 2 * PAD - w * scale(Infinity, height), ...STRIP.width);
  return { port: [left, 0, width, height], hud: [0, 0, left, height], isWhole };
}

const around = ([x, y], size) => [x - size, y - size, 2 * size, 2 * size];

/** The smallest [x, y, width, height] around both. */
function both([ax, ay, aw, ah], [bx, by, bw, bh]) {
  const [x, y] = [Math.min(ax, bx), Math.min(ay, by)];
  return [x, y, Math.max(ax + aw, bx + bw) - x, Math.max(ay + ah, by + bh) - y];
}

/**
 * What to show, as { key, room, rect }: the room the runner is in; between rooms where they left the last one
 * with the room they head for, or all of the map from the exit. It stays the same until they get somewhere or
 * change their mind, so the camera moves few times and never back and forth.
 */
function viewFor(fx, run, map, [left, top, right, bottom]) {
  const inside = roomAt(run, fx.place);
  if (inside) return { key: `in ${inside.key}`, room: inside.key, rect: inside.rect };
  const goal = goalOf(run);
  if (!goal && fx.view) return fx.view;
  const ahead = goal && roomAhead(run, fx.place, goal);
  const key = `to ${ahead ? ahead.key : 'exit'}`;
  if (fx.view?.key === key) return fx.view;
  const isAtExit = Math.hypot(fx.place[0] - map.exit[0], fx.place[1] - map.exit[1]) < EXIT;
  const glance = Math.min((right - left) / map.w, (bottom - top) / map.h);
  const rect = ahead && isAtExit && glance >= LEAST_GLANCE
    ? [0, 0, map.w, map.h]
    : both(around(fx.place, 2), ahead ? ahead.rect : around(map.exit, 4));
  return { key, room: ahead?.key ?? null, rect };
}

/**
 * The camera, as { x, y, scale }, that shows a rectangle in the port, but no closer than a room. It is up against
 * the side away from the strip, so that all the free space is together, for the window of a container.
 */
function showing([x, y, w, h], map, { port: [left, top, right, bottom], hud }) {
  const [wide, tall] = [Math.max(w, largest(map)[0]), Math.max(h, largest(map)[1])];
  const scale = Math.min((right - left - 2 * PAD) / wide, (bottom - top - 2 * PAD) / tall);
  const [spareX, spareY] = [(right - left - 2 * PAD) / scale - wide, (bottom - top - 2 * PAD) / scale - tall];
  const isBeside = hud?.[1] === 0;
  return { x: x + w / 2 - (isBeside ? spareX / 2 : 0), y: y + h / 2 + (hud && !isBeside ? spareY / 2 : 0), scale };
}

const showingAll = ({ w, h }, [left, top, right, bottom]) => ({
  x: w / 2, y: h / 2, scale: Math.min((right - left) / (w + 2 * EDGE), (bottom - top) / (h + 2 * EDGE)),
});

/** How much larger than the ground figures are drawn, so that they can always be told apart. */
export const largerAt = (scale) => Math.min(MOST_LARGER, Math.max(1, FIGURES / scale));

/** Turns a map point into one on the canvas. */
export const projection = ({ x, y, scale }, { port: [left, top, right, bottom] }) => ([px, py]) => (
  [(px - x) * scale + (left + right) / 2, (py - y) * scale + (top + bottom) / 2]);

/** The camera and frame there will be when it has settled on the room with this point in it. */
export function settledOn(run, point, width, height) {
  const map = MAPS[run.map];
  const frame = frameFor(map, width, height);
  const { rect } = roomAt(run, point) ?? { rect: [0, 0, map.w, map.h] };
  return { frame, rect, camera: frame.isWhole ? showingAll(map, frame.port) : showing(rect, map, frame) };
}

/** Moves the camera on by `dt` ms. Sets `frame`, `view` and `camera` of `fx`. */
export function moveCamera(fx, run, width, height, dt) {
  const map = MAPS[run.map];
  const size = `${width}×${height}`;
  const isNew = !fx.camera || fx.frame.size !== size || dt > AWAY;
  if (isNew) fx.frame = { ...frameFor(map, width, height), size };
  const { frame } = fx;
  fx.view = viewFor(fx, run, map, frame.port);
  const wanted = frame.isWhole ? showingAll(map, frame.port) : showing(fx.view.rect, map, frame);
  if (isNew || fx.reduced) {
    fx.camera = wanted;
    return;
  }
  // Moving what is shown instead of the scale keeps all in view that is in view both before and after.
  const share = 1 - Math.exp(-dt / GLIDE);
  const mix = (from, to) => from + (to - from) * share;
  const { x, y, scale } = fx.camera;
  fx.camera = { x: mix(x, wanted.x), y: mix(y, wanted.y), scale: 1 / mix(1 / scale, 1 / wanted.scale) };
}
