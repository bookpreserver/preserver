// The map of a run: the ground, containers, guards and the runner, seen through a camera. Where it does not
// show the whole map, a small one is in a strip beside it.

import B from '../data/balance.js';
import { GUARDS } from '../data/guards.js';
import { MAPS } from '../data/maps.js';
import { total } from '../sim/body.js';
import { isOutside } from '../sim/rooms.js';
import { areaStatus, progress, squares } from '../sim/watch.js';
import { wayPoints } from '../sim/world.js';
import { drawEffects, drawWords } from './mapEffects.js';
import { largerAt, moveCamera, projection } from './mapCamera.js';
import { drawHud, drawLabel } from './mapLabels.js';
import { expire, moveGuards, moveRunner, shakeAt } from './mapFx.js';
import { nearest } from './mapWindow.js';
import { colour, drawContainer, drawDowned, drawExit, drawGuard, drawRunner } from './mapSprites.js';

const MAX_RATIO = 2; // more pixels than this cost time and cannot be seen
const STEPS = 370; // ms for a step of each foot, which makes a stride about as long as the way walked meanwhile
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

// --- The ground ---

function drawStreets(x, { ground, exit: [ex, ey] }) {
  const [left, top, width, height] = ground;
  x.fillStyle = '#0a0d0e';
  x.fillRect(left - 60, top - 60, width + 120, height + 120);
  x.fillStyle = '#0f1314';
  x.fillRect(...ground);
  x.fillStyle = '#161b1d';
  x.fillRect(ex - 6, top, 12, height);
  x.fillRect(left, ey - 3.5, width, 7);
  x.setLineDash([2, 2.4]);
  x.strokeStyle = '#2c3436';
  x.lineWidth = 0.25;
  x.beginPath();
  x.moveTo(ex, top);
  x.lineTo(ex, top + height);
  x.moveTo(left, ey);
  x.lineTo(left + width, ey);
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

function drawContainers(x, containers, areas, size) {
  for (const box of containers) {
    larger(x, box.x, box.y, size, () => drawContainer(x, box.type, box.open ? 'open' : areas[box.area].isOut ? 'away' : 'closed', box.locked));
  }
}

/** Draws around a point that much larger than the ground. */
const larger = (x, px, py, size, draw) => at(x, px, py, () => {
  x.scale(size, size);
  draw();
});

/** The way to go, as a dashed line that turns where the runner will. */
function drawWay(x, run, from, now, size) {
  if (run.phase !== 'walk') return;
  const points = wayPoints(run, from);
  if (!points.length) return;
  x.strokeStyle = colour('lime');
  x.globalAlpha = 0.6;
  x.lineWidth = 0.28 * size;
  x.setLineDash([0.9 * size, 1.1 * size]);
  x.beginPath();
  x.moveTo(...from);
  for (const point of points) x.lineTo(...point);
  x.stroke();
  x.setLineDash([]);
  x.globalAlpha = 0.45 + 0.25 * Math.sin(now / 200);
  if (run.target !== 'exit') ring(x, ...points.at(-1), 2.6 * size, 1, colour('lime'), 0.28 * size);
  x.globalAlpha = 1;
}

function drawHealth(x, px, py, share, tint) {
  x.fillStyle = '#000000';
  x.fillRect(px - 1.8, py - 2.9, 3.6, 0.75);
  x.fillStyle = tint;
  x.fillRect(px - 1.65, py - 2.75, 3.3 * share, 0.45);
}

function drawGroup(x, fx, { run }, group, isAway, now) {
  const size = fx.larger;
  const isFighting = run.fight?.group === group.id;
  if (!group.done && !run.skipped[group.area] && !isFighting) { // how close the runner can come
    x.globalAlpha = 0.07;
    x.fillStyle = colour(GUARDS[group.guards[0].kind].side);
    x.beginPath();
    x.arc(...fx.places[group.id], B.run.notice, 0, Math.PI * 2);
    x.fill();
  }
  group.guards.forEach(({ kind, hp }, i) => {
    const { side, hp: full } = GUARDS[kind];
    const { spot: [gx, gy], facing } = fx.guards[`${group.id}:${i}`];
    const isUp = hp > 0 && !group.done; // a group that gave up has left
    const fade = isUp ? 1 : 1 - (now - (fx.downs[`${group.id}:${i}`] ?? -Infinity)) / DOWN_FOR;
    x.globalAlpha = isAway ? 0.4 : 1;
    if (!isUp && hp <= 0) {
      x.globalAlpha = 0.35;
      larger(x, gx, gy, size, () => drawDowned(x, side));
    }
    if (fade <= 0) return;
    if (!isUp) x.globalAlpha = Math.min(1, fade);
    larger(x, gx, gy, size, () => {
      x.rotate(facing);
      if (!isUp) x.scale(fade, fade);
      drawGuard(x, kind, side, fx.reduced ? 0 : now + i * 400);
    });
    x.globalAlpha = 1;
    if (isUp && (isFighting || hp < full)) larger(x, gx, gy, size, () => drawHealth(x, 0, 0, hp / full, colour(side)));
  });
  x.globalAlpha = 1;
}

function drawTheRunner(x, fx, state, now) {
  const { run, body } = state;
  const [px, py] = fx.runner;
  const size = fx.larger;
  const glow = x.createRadialGradient(px, py, 0, px, py, 8);
  glow.addColorStop(0, 'rgb(200 255 0 / 20%)');
  glow.addColorStop(1, 'rgb(200 255 0 / 0%)');
  x.fillStyle = glow;
  x.fillRect(px - 8, py - 8, 16, 16);

  const hurt = fx.list.some(({ kind, target, at: since }) => kind === 'number' && target === 'runner' && now - since < 90);
  const pack = squares(run.pack);
  larger(x, px, py, size, () => {
    x.rotate(fx.facing);
    x.scale(1.12, 1.12);
    drawRunner(x, fx.moving ? now / STEPS : 0, pack.used / pack.total, hurt);
  });

  const done = progress(state);
  if (run.fight) larger(x, px, py, size, () => drawHealth(x, 0, -0.2, total(body), colour('lime')));
  if (done === null) return;
  const searched = { open: run.target, identify: run.search?.from }[run.phase];
  const box = run.containers.find(({ id }) => id === searched);
  const [cx, cy] = box ? [box.x, box.y] : [px, py];
  x.globalAlpha = 0.9;
  ring(x, cx, cy, 2.75 * size, 1, '#2b3335', 0.5 * size);
  x.globalAlpha = 1;
  ring(x, cx, cy, 2.75 * size, done, colour(box || run.target === 'exit' ? 'lime' : 'cyan'), 0.5 * size);
}

/** The line between what is searched and its window. */
function drawTie(x, { box }, [px, py], size) {
  const [ex, ey] = nearest(box, [px, py]);
  const length = Math.hypot(ex - px, ey - py);
  const from = Math.min(1, (3.1 * size) / length); // outside the ring around it
  x.strokeStyle = colour('cyan');
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(px + (ex - px) * from, py + (ey - py) * from);
  x.lineTo(ex, ey);
  x.stroke();
  x.fillStyle = colour('cyan');
  x.fillRect(ex - 3, ey - 3, 6, 6);
}

// --- All of it ---

/** Draws the run as it is this moment. The canvas has to be fitted, and `fx` told of every step. */
export function drawMap(canvas, state, fx) {
  const { run } = state;
  const { ratio } = canvas;
  if (!ratio || !canvas.width || !fx.samples.length) return;
  const map = MAPS[run.map];
  const now = performance.now();
  const gone = now - fx.drawnAt;
  const dt = Math.min(100, gone);
  fx.drawnAt = now;
  const [width, height] = [canvas.width / ratio, canvas.height / ratio];
  expire(fx, now);
  moveRunner(fx, state, dt);
  moveCamera(fx, run, width, height, gone);

  const { scale } = fx.camera;
  fx.larger = largerAt(scale);
  moveGuards(fx, state, dt, now);
  const { port, hud } = fx.frame;
  const steady = projection(fx.camera, fx.frame);
  const [sx, sy] = shakeAt(fx, now);
  const [ox, oy] = steady([0, 0]).map((n, i) => n + [sx, sy][i]);
  const project = ([mx, my]) => [mx * scale + ox, my * scale + oy];
  const areas = areaStatus(state);
  const still = fx.reduced ? 0 : now;

  const x = canvas.getContext('2d');
  const inUnits = () => x.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * ox, ratio * oy);
  const inPixels = () => x.setTransform(ratio, 0, 0, ratio, 0, 0);
  x.save();
  inPixels();
  x.beginPath();
  x.rect(port[0], port[1], port[2] - port[0], port[3] - port[1]);
  x.clip();

  inUnits();
  drawStreets(x, map);
  for (const area of areas) drawArea(x, area);

  // Names lie on the ground, beside what is there if they can. They don't shake, or they would come and go.
  inPixels();
  const [containers, groups] = [run.containers, run.groups].map((list) => list.filter(isOutside)); // rooms are not shown yet
  const things = [map.exit, ...containers.map((box) => [box.x, box.y])]; // what moves would make the names move
  const taken = things.map(steady).map(([px, py]) => [px, py, px, py].map((n, i) => n + (i < 2 ? -1 : 1) * 2 * scale * fx.larger));
  const labels = [];
  areas.forEach((area, index) => {
    if (hud && index === fx.view.room) return; // its name is in the strip
    const box = drawLabel(x, area, steady, port, [...labels, ...taken], labels);
    if (box) labels.push(box);
  });

  inUnits();
  drawContainers(x, containers, areas, fx.larger);
  larger(x, ...map.exit, fx.larger, () => drawExit(x, still, Boolean(run.leaving)));
  drawWay(x, run, fx.runner, still, fx.larger);
  for (const group of groups) drawGroup(x, fx, state, group, areas[group.area].isOut, now);
  drawTheRunner(x, fx, state, now);
  drawEffects(x, fx, now);

  inPixels();
  drawWords(x, fx, now, project, port, labels);
  x.restore();
  inPixels();
  if (hud) drawHud(x, hud, fx, state, map, areas);
  if (fx.window) drawTie(x, fx.window, steady(fx.window.spot), scale * fx.larger);
}
