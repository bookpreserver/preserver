// Names on the map of a run, and the small map in its corner. Both are in pixels.

import { colour } from './mapSprites.js';

const wraps = new Map(); // lines by text, font and width, since measuring is slow

function wrap(x, text, width) {
  const key = `${x.font}|${Math.round(width / 8)}|${text}`;
  if (!wraps.has(key)) {
    const lines = [''];
    for (const word of text.split(' ')) {
      const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (lines.at(-1) && x.measureText(longer).width > width) lines.push(word);
      else lines[lines.length - 1] = longer;
    }
    wraps.set(key, { lines, width: Math.max(...lines.map((line) => x.measureText(line).width)) });
  }
  return wraps.get(key);
}

const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * An area's name and state above its top edge, or inside the part of it that is in view if that is
 * off the screen or would cover one of the `taken` boxes.
 * Returns the box it takes as [left, top, right, bottom], or null if there is no room for it.
 */
export function drawLabel(x, { name, side, rect, isOut, text }, project, width, height, taken = []) {
  const [left, top] = project([rect[0], rect[1]]);
  const [right, bottom] = project([rect[0] + rect[2], rect[1] + rect[3]]);
  const from = Math.max(left, 6);
  const room = Math.min(right, width - 6) - from;
  const big = width > 600;
  if (room < (big ? 110 : 72) || bottom < 48 || top > height - 24) return null;

  const fonts = [`800 ${big ? 14 : 12.5}px Archivo, sans-serif`, `650 ${big ? 13 : 12}px Archivo, sans-serif`];
  const row = big ? 16 : 14.5;
  x.font = fonts[0];
  const title = wrap(x, name.toUpperCase(), room - 8);
  x.font = fonts[1];
  const status = wrap(x, text, room - 8);
  const tall = (title.lines.length + status.lines.length) * row + 5;
  const wide = Math.max(title.width, status.width) + 10;
  const y = [top - tall - 2, top + 3]
    .map((wanted) => Math.min(bottom - tall, Math.max(wanted, 4)))
    .find((at) => !taken.some((box) => overlap([from, at, from + wide, at + tall], box)));
  if (y === undefined) return null;

  x.fillStyle = 'rgb(7 9 10 / 78%)';
  x.fillRect(from, y, wide, tall);
  x.fillStyle = colour(side);
  x.fillRect(from, y, 2.5, tall);
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  let at = y + row / 2 + 3;
  for (const [lines, font, fill] of [
    [title.lines, fonts[0], isOut ? '#b4bcbd' : colour(side === 'valu' ? side : 'pink-text')],
    [status.lines, fonts[1], isOut ? '#ffffff' : '#b4bcbd'],
  ]) {
    x.font = font;
    x.fillStyle = fill;
    for (const line of lines) {
      x.fillText(line, from + 6, at);
      at += row;
    }
  }
  return [from, y, from + wide, y + tall];
}

/** The whole map in the corner, with what the camera shows marked on it. */
export function drawOverview(x, fx, { run }, map, areas, width, height) {
  if (fx.zoomed <= 0.02) return;
  const scale = Math.min(170, width * 0.29) / map.w;
  const left = 8;
  const top = height - map.h * scale - 8;
  x.save();
  x.globalAlpha = fx.zoomed;
  x.translate(left, top);
  x.scale(scale, scale);
  x.fillStyle = 'rgb(5 7 8 / 96%)';
  x.fillRect(0, 0, map.w, map.h);
  x.lineWidth = 1 / scale;
  for (const { side, rect, isOut } of areas) {
    x.globalAlpha = fx.zoomed * (isOut ? 0.16 : 0.42);
    x.fillStyle = colour(side);
    x.fillRect(...rect);
    x.globalAlpha = fx.zoomed * (isOut ? 0.5 : 1);
    x.strokeStyle = colour(side);
    x.strokeRect(...rect);
  }
  x.globalAlpha = fx.zoomed;
  x.fillStyle = '#edf0ef';
  for (const box of run.containers) if (!box.open && !areas[box.area].isOut) x.fillRect(box.x - 1, box.y - 1, 2, 2);
  const lime = colour('lime');
  x.strokeStyle = lime;
  x.strokeRect(map.exit[0] - 3, map.exit[1] - 3, 6, 6);
  x.fillStyle = lime;
  x.beginPath();
  x.arc(...fx.runner, 3 / Math.max(scale, 0.7), 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = '#8a9495';
  x.strokeRect(0, 0, map.w, map.h);
  x.restore();
}
