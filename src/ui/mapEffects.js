// Draws the short effects of a run: shots, damage, finds. Those in map units grow with the figures.

import { colour } from './mapSprites.js';
import { placeOf } from './mapFx.js';

const ease = (n) => 1 - (1 - n) ** 3;

let size = 1; // how much larger than the ground everything is, set before each drawing

function line(x, ax, ay, bx, by, stroke, width) {
  x.beginPath();
  x.moveTo(ax, ay);
  x.lineTo(bx, by);
  x.strokeStyle = stroke;
  x.lineWidth = width * size;
  x.stroke();
}

/** Where a shot starts and ends. A miss passes beside its target. */
function ends(fx, { from, to, hit, side }) {
  const [ax, ay] = placeOf(fx, from);
  const [bx, by] = placeOf(fx, to);
  const length = Math.hypot(bx - ax, by - ay) || 1;
  const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
  const off = hit ? side * 0.6 : Math.sign(side) * (1.4 + Math.abs(side));
  const reach = hit ? length - 0.6 : length + 3;
  return { ax: ax + ux * 1.9 * size, ay: ay + uy * 1.9 * size, bx: ax + ux * reach - uy * off, by: ay + uy * reach + ux * off };
}

function flash(x, px, py, radius, fill) {
  x.beginPath();
  x.arc(px, py, radius * size, 0, Math.PI * 2);
  x.fillStyle = fill;
  x.fill();
}

/** A bullet with a tail, flying from a to b. */
function bullet(x, { ax, ay, bx, by }, age, tint, width) {
  const head = Math.min(1, age * 1.5);
  const tail = Math.max(0, head - 0.38);
  const at = (n) => [ax + (bx - ax) * n, ay + (by - ay) * n];
  line(x, ...at(tail), ...at(head), tint, width);
  line(x, ...at((tail + head * 2) / 3), ...at(head), '#ffffff', width * 0.6);
}

const SHAPES = {
  tracer(x, fx, effect, age) {
    const path = ends(fx, effect);
    const tint = colour(effect.colour);
    if (age < 0.35) flash(x, path.ax, path.ay, effect.heavy ? 0.9 : 0.6, tint);
    bullet(x, path, age, tint, effect.heavy ? 0.55 : 0.36);
    if (effect.hit && age > 0.66) flash(x, path.bx, path.by, 0.9 * (1 - age) + 0.25, '#ffffff');
  },
  spread(x, fx, effect, age) {
    const { ax, ay, bx, by } = ends(fx, effect);
    const tint = colour(effect.colour);
    if (age < 0.4) flash(x, ax, ay, 1.2, tint);
    for (let n = -3; n <= 3; n++) {
      const wide = n * 0.5;
      const length = Math.hypot(bx - ax, by - ay) || 1;
      bullet(x, { ax, ay, bx: bx - ((by - ay) / length) * wide, by: by + ((bx - ax) / length) * wide }, age, tint, 0.24);
    }
  },
  beam(x, fx, effect, age) {
    const { ax, ay, bx, by } = ends(fx, effect);
    const tint = colour(effect.colour);
    const width = effect.heavy ? 1.5 : 0.95;
    x.globalAlpha = (1 - age) * 0.4;
    line(x, ax, ay, bx, by, tint, width * 1.8);
    x.globalAlpha = 1 - age;
    line(x, ax, ay, bx, by, tint, width * 0.7);
    line(x, ax, ay, bx, by, '#ffffff', width * 0.28);
    if (effect.hit) flash(x, bx, by, width, tint);
  },
  bite(x, fx, effect, age) {
    const [cx, cy] = placeOf(fx, effect.to);
    x.globalAlpha = 1 - age;
    for (const n of [-0.7, 0, 0.7]) {
      const reach = 1.7 * ease(age);
      line(x, cx + (n - 1) * size, cy - size, cx + (n - 1 + reach) * size, cy + (reach - 1) * size, effect.hit ? colour(effect.colour) : '#8a9495', 0.3);
    }
  },
  down(x, fx, { place: [cx, cy], colour: name }, age) {
    x.globalAlpha = 1 - age;
    const reach = (1 + ease(age) * 3.2) * size;
    x.beginPath();
    x.arc(cx, cy, reach, 0, Math.PI * 2);
    x.strokeStyle = colour(name);
    x.lineWidth = (0.4 * (1 - age) + 0.1) * size;
    x.stroke();
    for (let n = 0; n < 7; n++) {
      const angle = n * 0.9 + cx;
      const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
      line(x, cx + ux * reach * 0.7, cy + uy * reach * 0.7, cx + ux * reach, cy + uy * reach, '#ffffff', 0.22);
    }
  },
  burst(x, fx, { place: [cx, cy], rarity, empty }, age) {
    const tint = rarity === null ? (empty ? '#6b7678' : '#edf0ef') : colour(`rarity-${rarity}`);
    const worth = 1 + (rarity ?? 0);
    const reach = (1.6 + ease(age) * (2 + worth * 1.6)) * size;
    x.globalAlpha = (1 - age) * 0.25;
    flash(x, cx, cy, (reach * 0.9) / size, tint);
    x.globalAlpha = 1 - age;
    const rays = empty ? 0 : 6 + worth * 3;
    for (let n = 0; n < rays; n++) {
      const angle = (n / rays) * Math.PI * 2 + cy;
      const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
      line(x, cx + ux * reach * 0.6, cy + uy * reach * 0.6, cx + ux * reach * 1.15, cy + uy * reach * 1.15, tint, 0.22);
    }
    x.beginPath();
    x.arc(cx, cy, reach, 0, Math.PI * 2);
    x.lineWidth = 0.26 * size;
    x.strokeStyle = tint;
    x.stroke();
  },
};

const ageOf = ({ at, life }, now) => (now - at) / life;

/** Shots and bursts, in map units. */
export function drawEffects(x, fx, now) {
  size = fx.larger;
  x.lineCap = 'round';
  for (const effect of fx.list) {
    const age = ageOf(effect, now);
    if (age < 0 || age > 1 || !SHAPES[effect.kind]) continue;
    SHAPES[effect.kind](x, fx, effect, age);
    x.globalAlpha = 1;
  }
  x.lineCap = 'butt';
}

const TEXTS = {
  number: ({ dmg, crit, colour: name }) => {
    const text = `${Math.max(1, Math.round(dmg))}${crit ? '!' : ''}`;
    return { text, fill: colour(name), size: crit ? 21 : 16, rise: 26, from: 20 };
  },
  miss: ({ text }) => ({ text, fill: '#8d9899', size: 11.5, rise: 14, from: 16 }),
  pop: ({ text, colour: name, line: row }) => ({ text, fill: colour(name), size: 13.5, rise: 20, from: 24 + row * 16 }),
};

/** Moves a word, as its middle and half its size, the shortest way out from under the window, within the port. */
function beside(box, [x, y], [w, h], [left, top, right, bottom]) {
  if (!box || x + w <= box[0] || x - w >= box[2] || y + h <= box[1] || y - h >= box[3]) return [x, y];
  const ways = [[box[0] - w - 2, y], [box[2] + w + 2, y], [x, box[1] - h - 2], [x, box[3] + h + 2]]
    .filter(([toX, toY]) => toX - w >= left && toX + w <= right && toY - h >= top && toY + h <= bottom);
  return ways.toSorted((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))[0] ?? [x, y];
}

/** Whether finds rising from a point would run over one of the boxes. */
const isUnder = (boxes, px, py) => boxes.some(([left, top, right, bottom]) => (
  px + 80 > left && px - 80 < right && py > top && py - 90 < bottom));

/**
 * Damage and finds in words, in pixels. `project` turns a map point into a point on the canvas.
 * They stay inside the `port`, [left, top, right, bottom]. Finds go down instead of up where they would cover
 * one of the `labels`.
 */
export function drawWords(x, fx, now, project, [left, top, right, bottom], labels) {
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  for (const effect of fx.list) {
    const age = ageOf(effect, now);
    if (age < 0 || age > 1 || !TEXTS[effect.kind]) continue;
    const { text, fill, size: wanted, rise, from } = TEXTS[effect.kind](effect);
    const [px, py] = project(placeOf(fx, effect.place));
    x.globalAlpha = Math.min(1, (1 - age) * 2.2);
    x.font = `800 ${wanted}px Archivo, sans-serif`;
    const wide = x.measureText(text).width + 8;
    const shrunk = Math.min(1, (right - left) / wide); // a long name on a small map
    if (shrunk < 1) x.font = `800 ${wanted * shrunk}px Archivo, sans-serif`;
    const half = (wide * shrunk) / 2;
    const atX = Math.min(right - half, Math.max(left + half, px + (effect.aside ?? 0) * 26));
    const away = from + rise * ease(age);
    const atY = effect.kind === 'pop' && isUnder(labels, px, py) ? py + away : py - away;
    const inside = Math.min(bottom - wanted * 0.7, Math.max(top + wanted * 0.7, atY));
    const [clearX, clearY] = beside(fx.window?.box, [atX, inside], [half, wanted * 0.7], [left, top, right, bottom]);
    x.strokeStyle = '#07090a';
    x.lineWidth = 4;
    x.strokeText(text, clearX, clearY);
    x.fillStyle = fill;
    x.fillText(text, clearX, clearY);
  }
  x.globalAlpha = 1;
}
