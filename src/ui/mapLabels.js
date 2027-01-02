// Names on the map of a run, and the strip with the small map. Both are in pixels.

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

const isFree = (box, taken) => !taken.some((other) => overlap(box, other));

/** Name and state of an area, as rows with their size. */
function wordsFor(x, { name, side, isOut, text }, room, big) {
  const fonts = [`800 ${big ? 14 : 12.5}px Archivo, sans-serif`, `650 ${big ? 13 : 12}px Archivo, sans-serif`];
  const row = big ? 16 : 14.5;
  x.font = fonts[0];
  const title = wrap(x, name.toUpperCase(), room - 8);
  x.font = fonts[1];
  const status = wrap(x, text, room - 8);
  const rows = [
    ...title.lines.map((line) => [line, fonts[0], isOut ? '#b4bcbd' : colour(side === 'directorate' ? 'pink-text' : side)]),
    ...status.lines.map((line) => [line, fonts[1], isOut ? '#ffffff' : '#b4bcbd']),
  ];
  return { rows, row, wide: Math.max(title.width, status.width) + 10, tall: rows.length * row + 5 };
}

function writeWords(x, { rows, row, tall }, side, left, top) {
  x.fillStyle = colour(side);
  x.fillRect(left, top, 2.5, tall);
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  rows.forEach(([line, font, fill], i) => {
    x.font = font;
    x.fillStyle = fill;
    x.fillText(line, left + 6, top + row * (i + 0.5) + 3);
  });
}

/**
 * An area's name and state above its top edge, or inside the part of it that is in the `port`, where it covers
 * none of the `taken` boxes. If there is no such place it covers no other `names` at least, and what stands
 * there is drawn over it.
 * Returns the box it takes as [left, top, right, bottom], or null if there is no room for it.
 */
export function drawLabel(x, area, project, port, taken = [], names = []) {
  const { side, rect } = area;
  const [left, top] = project([rect[0], rect[1]]);
  const [right, bottom] = project([rect[0] + rect[2], rect[1] + rect[3]]);
  const from = Math.max(left, port[0] + 6);
  const until = Math.min(right, port[2] - 6);
  const big = port[2] - port[0] > 600;
  if (until - from < (big ? 110 : 72) || bottom < port[1] + 48 || top > port[3] - 24) return null;

  const words = wordsFor(x, area, until - from, big);
  const { wide, tall } = words;
  const lowest = Math.min(bottom, port[3] - 4) - tall;
  const heights = [top - tall - 2, top + 3, lowest - 3, (top + lowest) / 2].map((y) => Math.min(lowest, Math.max(y, port[1] + 4)));
  const boxes = heights.flatMap((y) => [from, until - wide, (from + until - wide) / 2].map((at) => [at, y, at + wide, y + tall]));
  const box = boxes.find((each) => isFree(each, taken)) ?? boxes.find((each) => isFree(each, names));
  if (!box) return null;
  x.fillStyle = 'rgb(7 9 10 / 78%)';
  x.fillRect(box[0], box[1], wide, tall);
  writeWords(x, words, side, box[0], box[1]);
  return box;
}

/** The whole map, small, with its top left corner here. */
function drawOverview(x, fx, { run }, map, areas, left, top, scale) {
  x.save();
  x.translate(left, top);
  x.scale(scale, scale);
  x.translate(-map.ground[0], -map.ground[1]);
  x.fillStyle = '#050708';
  x.fillRect(...map.ground);
  x.lineWidth = 1 / scale;
  areas.forEach(({ side, rect, isOut }, index) => {
    x.globalAlpha = isOut ? 0.16 : index === fx.view.room ? 0.6 : 0.3;
    x.fillStyle = colour(side);
    x.fillRect(...rect);
    x.globalAlpha = isOut ? 0.5 : 1;
    x.strokeStyle = colour(side);
    x.strokeRect(...rect);
  });
  x.globalAlpha = 1;
  const lime = colour('lime');
  x.strokeStyle = lime;
  x.strokeRect(map.exit[0] - 3, map.exit[1] - 3, 6, 6);
  x.fillStyle = lime;
  x.beginPath();
  x.arc(...fx.runner, 2.6 / scale, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = '#8a9495';
  x.strokeRect(...map.ground);
  x.restore();
}

const HOME = { name: 'Exit', side: 'lime', isOut: false, text: 'On the way out' };

/** The strip beside the map: the small map, and the room the runner is in or heads for. */
export function drawHud(x, [left, top, right, bottom], fx, state, map, areas) {
  x.fillStyle = '#0a0d0e';
  x.fillRect(left, top, right - left, bottom - top);
  x.fillStyle = '#2f3638';
  const isBelow = top > 0; // of the map, otherwise beside it
  if (isBelow) x.fillRect(left, top, right - left, 1);
  else x.fillRect(right - 1, top, 1, bottom - top);
  const [wide, tall] = [right - left - 12, bottom - top - 10];
  const [, , width, height] = map.ground;
  const area = areas[fx.view.room] ?? HOME;
  const isOpen = (...box) => !fx.window || !overlap(box, fx.window.box); // nothing half under the window
  if (isBelow) {
    const scale = tall / height;
    const across = width * scale;
    if (isOpen(left + 6, top + 6, left + 6 + across, top + 6 + tall)) drawOverview(x, fx, state, map, areas, left + 6, top + 6, scale);
    const words = wordsFor(x, area, wide - across - 10, false);
    const [atX, atY] = [left + across + 16, top + 1 + (bottom - top - words.tall) / 2];
    if (isOpen(atX, atY, atX + words.wide, atY + words.tall)) writeWords(x, words, area.side, atX, atY);
    return;
  }
  const words = wordsFor(x, area, wide, false);
  if (isOpen(left + 6, top + 6, left + 6 + words.wide, top + 6 + words.tall)) writeWords(x, words, area.side, left + 6, top + 6);
  const scale = Math.min(wide / width, (tall - words.tall - 6) / height);
  const atY = bottom - 6 - height * scale;
  if (scale > 0.25 && isOpen(left + 6, atY, left + 6 + width * scale, bottom - 6)) drawOverview(x, fx, state, map, areas, left + 6, atY, scale);
}
