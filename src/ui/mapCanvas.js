// The map of a run: the ground, containers, guards and the runner, seen through a camera. On a narrow
// screen the camera follows the runner. Wherever it does not show the whole map, a small one is in the corner.

import B from '../data/balance.js';
import { GUARDS } from '../data/guards.js';
import { MAPS } from '../data/maps.js';
import { total } from '../sim/body.js';
import { areaStatus, progress, squares } from '../sim/watch.js';
import { drawEffects, drawWords } from './mapEffects.js';
import { drawLabel, drawOverview } from './mapLabels.js';
import { expire, guardSpot, moveRunner, shakeAt } from './mapFx.js';
import { colour, drawContainer, drawDowned, drawExit, drawGuard, drawRunner } from './mapSprites.js';

const MAX_RATIO = 2; // more pixels than this cost time and cannot be seen
const MIN_WHOLE = 4.4; // pixels per map unit under which the whole map is too small to read
const ACROSS = { follow: 88, fight: 66, wideFight: 115 }; // map units shown across the canvas
const OVERSCROLL = 9; // map units shown past the edge, which keeps the runner clear of the small map
const DOWN_FOR = 500; // ms a downed guard takes to fade

/** Keeps the canvas as sharp as the screen, whatever its size. A new size empties it, so `redraw` is called at once. */
export function fitCanvas(canvas, redraw) {
  const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
    const ratio = Math.min(MAX_RATIO, devicePixelRatio || 1);
    const size = [Math.round(width * ratio), Math.round(height * ratio)];
    if (!size[0] || !size[1] || (canvas.width === size[0] && canvas.height === size[1] && canvas.ratio)) return;
    [canvas.width, canvas.height] = size;
    canvas.ratio = ratio;
    redraw();
  });
  observer.observe(canvas);
}

// --- Camera ---

const middle = (size, shown) => (at) => {
  const least = shown / 2 - OVERSCROLL;
  return least > size - least ? size / 2 : Math.min(size - least, Math.max(least, at));
};

/** Moves the camera towards what matters: the fight, else the whole map if it is readable, else the runner. */
function moveCamera(fx, { run }, map, width, height, dt) {
  const fit = Math.min(width / map.w, height / map.h);
  const isWhole = fit >= MIN_WHOLE;
  const base = isWhole ? fit : width / ACROSS.follow;
  const group = !fx.reduced && run.fight && run.groups.find(({ id }) => id === run.fight.group);

  const scale = group ? Math.max(base, width / (isWhole ? ACROSS.wideFight : ACROSS.fight)) : base;
  let [px, py] = fx.runner;
  if (group) [px, py] = [(px + group.x) / 2, (py + group.y) / 2];
  const wanted = isWhole && !group
    ? { x: map.w / 2, y: map.h / 2, scale }
    : { x: middle(map.w, width / scale)(px), y: middle(map.h, height / scale)(py), scale };

  const share = fx.camera && !fx.reduced ? 1 - Math.exp(-dt / 260) : 1;
  const from = fx.camera ?? wanted;
  fx.camera = Object.fromEntries(Object.keys(wanted).map((key) => [key, from[key] + (wanted[key] - from[key]) * share]));
  fx.zoomed = isWhole ? Math.min(1, (fx.camera.scale / fit - 1) * 4) : 1;
}

// --- The ground ---

function drawStreets(x, map) {
  x.fillStyle = '#0a0d0e';
  x.fillRect(-60, -60, map.w + 120, map.h + 120);
  x.fillStyle = '#0f1314';
  x.fillRect(0, 0, map.w, map.h);
  const [ex, ey] = map.exit;
  x.fillStyle = '#161b1d';
  x.fillRect(ex - 6, 0, 12, map.h);
  x.fillRect(0, ey - 3.5, map.w, 7);
  x.setLineDash([2, 2.4]);
  x.strokeStyle = '#2c3436';
  x.lineWidth = 0.25;
  x.beginPath();
  x.moveTo(ex, 0);
  x.lineTo(ex, map.h);
  x.moveTo(0, ey);
  x.lineTo(map.w, ey);
  x.stroke();
  x.setLineDash([]);
}

/** Straight tiles on Valu's floors and stencilled stripes on the Directorate's. */
function drawFloor(x, side, [left, top, width, height]) {
  x.beginPath();
  if (side === 'valu') {
    for (let n = 6; n < width; n += 6) {
      x.moveTo(left + n, top);
      x.lineTo(left + n, top + height);
    }
    for (let n = 6; n < height; n += 6) {
      x.moveTo(left, top + n);
      x.lineTo(left + width, top + n);
    }
  } else {
    for (let n = 5; n < width + height; n += 5) {
      x.moveTo(left + Math.max(0, n - height), top + Math.min(height, n));
      x.lineTo(left + Math.min(width, n), top + Math.max(0, n - width));
    }
  }
  x.stroke();
}

function drawArea(x, { side, rect, isOut }) {
  const main = colour(side);
  x.fillStyle = side === 'valu' ? '#0d1719' : '#150b10';
  x.fillRect(...rect);
  x.globalAlpha = isOut ? 0.03 : 0.1;
  x.fillStyle = main;
  x.fillRect(...rect);
  x.globalAlpha = isOut ? 0.08 : 0.16;
  x.strokeStyle = main;
  x.lineWidth = 0.18;
  drawFloor(x, side, rect);
  x.globalAlpha = isOut ? 0.45 : 1;
  x.lineWidth = side === 'valu' ? 0.35 : 0.7;
  if (isOut) x.setLineDash([1.6, 1.4]);
  x.strokeRect(...rect);
  x.setLineDash([]);
  x.globalAlpha = 1;
}

// --- On the ground ---

function at(x, px, py, draw) {
  x.save();
  x.translate(px, py);
  draw();
  x.restore();
}

function ring(x, px, py, radius, share, stroke, width) {
  x.beginPath();
  x.arc(px, py, radius, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
  x.strokeStyle = stroke;
  x.lineWidth = width;
  x.stroke();
}

function drawContainers(x, { containers }, areas) {
  for (const box of containers) {
    at(x, box.x, box.y, () => drawContainer(x, box.type, box.open ? 'open' : areas[box.area].isOut ? 'away' : 'closed'));
  }
}

/** The way to go, as a dotted line that turns where the runner will. */
function drawWay(x, run, map, [px, py], now) {
  if (run.phase !== 'walk') return;
  const target = run.containers.find(({ id }) => id === run.target);
  const [gx, gy] = target ? [target.x, target.y] : map.exit;
  x.strokeStyle = colour('lime');
  x.globalAlpha = 0.6;
  x.lineWidth = 0.28;
  x.setLineDash([0.9, 1.1]);
  x.beginPath();
  x.moveTo(px, py);
  x.lineTo(gx, py);
  x.lineTo(gx, gy);
  x.stroke();
  x.setLineDash([]);
  x.globalAlpha = 0.45 + 0.25 * Math.sin(now / 200);
  if (target) ring(x, gx, gy, 2.6, 1, colour('lime'), 0.28);
  x.globalAlpha = 1;
}

function drawHealth(x, px, py, share, tint) {
  x.fillStyle = '#000000';
  x.fillRect(px - 1.8, py - 2.9, 3.6, 0.75);
  x.fillStyle = tint;
  x.fillRect(px - 1.65, py - 2.75, 3.3 * share, 0.45);
}

function drawGroup(x, fx, { run }, group, isAway, now) {
  const isFighting = run.fight?.group === group.id;
  if (!group.done && !run.skipped[group.area] && !isFighting) { // how close the runner can come
    x.globalAlpha = 0.07;
    x.fillStyle = colour(GUARDS[group.guards[0].kind].side);
    x.beginPath();
    x.arc(group.x, group.y, B.run.notice, 0, Math.PI * 2);
    x.fill();
  }
  group.guards.forEach(({ kind, hp }, i) => {
    const { side, hp: full } = GUARDS[kind];
    const [gx, gy] = guardSpot(group, i);
    const isUp = hp > 0 && !group.done; // a group that gave up has left
    const fade = isUp ? 1 : 1 - (now - (fx.downs[`${group.id}:${i}`] ?? -Infinity)) / DOWN_FOR;
    x.globalAlpha = isAway ? 0.4 : 1;
    if (!isUp && hp <= 0) {
      x.globalAlpha = 0.35;
      at(x, gx, gy, () => drawDowned(x, side));
    }
    if (fade <= 0) return;
    if (!isUp) x.globalAlpha = Math.min(1, fade);
    const idle = fx.reduced ? 0 : Math.sin(now / 1900 + group.id + i) * 0.7;
    const [rx, ry] = fx.runner;
    at(x, gx, gy, () => {
      x.rotate(isFighting ? Math.atan2(ry - gy, rx - gx) : group.id * 2.4 + i + idle);
      if (!isUp) x.scale(fade, fade);
      drawGuard(x, kind, side, fx.reduced ? 0 : now + i * 400);
    });
    x.globalAlpha = 1;
    if (isUp && (isFighting || hp < full)) drawHealth(x, gx, gy, hp / full, colour(side));
  });
  x.globalAlpha = 1;
}

function drawTheRunner(x, fx, state, now) {
  const { run, body } = state;
  const [px, py] = fx.runner;
  const glow = x.createRadialGradient(px, py, 0, px, py, 8);
  glow.addColorStop(0, 'rgb(200 255 0 / 20%)');
  glow.addColorStop(1, 'rgb(200 255 0 / 0%)');
  x.fillStyle = glow;
  x.fillRect(px - 8, py - 8, 16, 16);

  const hurt = fx.list.some(({ kind, target, at: since }) => kind === 'number' && target === 'runner' && now - since < 90);
  const pack = squares(run.pack);
  at(x, px, py, () => {
    x.rotate(fx.facing);
    x.scale(1.12, 1.12);
    drawRunner(x, fx.moving ? now / 520 : 0, pack.used / pack.total, hurt);
  });

  const done = progress(state);
  if (run.fight) drawHealth(x, px, py - 0.2, total(body), colour('lime'));
  if (done === null) return;
  const searched = { open: run.target, identify: run.search?.from }[run.phase];
  const box = run.containers.find(({ id }) => id === searched);
  const [cx, cy] = box ? [box.x, box.y] : [px, py];
  x.globalAlpha = 0.9;
  ring(x, cx, cy, 2.75, 1, '#2b3335', 0.5);
  x.globalAlpha = 1;
  ring(x, cx, cy, 2.75, done, colour(box || run.target === 'exit' ? 'lime' : 'cyan'), 0.5);
}

// --- All of it ---

/** Draws the run as it is this moment. The canvas has to be fitted, and `fx` told of every step. */
export function drawMap(canvas, state, fx) {
  const { run } = state;
  const { ratio } = canvas;
  if (!ratio || !canvas.width || !fx.samples.length) return;
  const map = MAPS[run.map];
  const now = performance.now();
  const dt = Math.min(100, now - fx.drawnAt);
  fx.drawnAt = now;
  const [width, height] = [canvas.width / ratio, canvas.height / ratio];
  expire(fx, now);
  moveRunner(fx, state, dt);
  moveCamera(fx, state, map, width, height, dt);

  const { x: cx, y: cy, scale } = fx.camera;
  const [sx, sy] = shakeAt(fx, now);
  const [ox, oy] = [width / 2 - cx * scale + sx, height / 2 - cy * scale + sy];
  const project = ([mx, my]) => [mx * scale + ox, my * scale + oy];
  const areas = areaStatus(state);
  const still = fx.reduced ? 0 : now;

  const x = canvas.getContext('2d');
  x.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * ox, ratio * oy);
  drawStreets(x, map);
  for (const area of areas) drawArea(x, area);
  drawContainers(x, run, areas);
  at(x, ...map.exit, () => drawExit(x, still, Boolean(run.leaving)));

  drawWay(x, run, map, fx.runner, still);
  for (const group of run.groups) drawGroup(x, fx, state, group, areas[group.area].isOut, now);

  x.setTransform(ratio, 0, 0, ratio, 0, 0);
  const steady = (point) => project(point).map((n, i) => n - [sx, sy][i]); // shaking would make names come and go
  const labels = [];
  for (const area of areas) {
    const box = drawLabel(x, area, steady, width, height, labels);
    if (box) labels.push(box);
  }

  x.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * ox, ratio * oy);
  drawTheRunner(x, fx, state, now);
  drawEffects(x, fx, now);

  x.setTransform(ratio, 0, 0, ratio, 0, 0);
  drawOverview(x, fx, state, map, areas, width, height);
  drawWords(x, fx, now, project, width, labels);
}
