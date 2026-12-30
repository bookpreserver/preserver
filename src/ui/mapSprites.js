// The shapes on the map, in map units, each drawn around the origin and facing right.

const tokens = new Map();

/** A colour from the stylesheet, by its token name. */
function token(name) {
  if (!tokens.has(name)) tokens.set(name, getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim());
  return tokens.get(name);
}

const SIDES = { valu: 'cyan', directorate: 'pink' };

/** A colour by name: a side, an accent, 'rarity-2' or 'white'. */
export const colour = (name) => (name === 'white' ? '#edf0ef' : token(SIDES[name] ?? name));

const INK = '#07090a';

function shape(x, points, close = true) {
  x.beginPath();
  for (let i = 0; i < points.length; i += 2) x.lineTo(points[i], points[i + 1]);
  if (close) x.closePath();
}

function disc(x, cx, cy, r) {
  x.beginPath();
  x.arc(cx, cy, r, 0, Math.PI * 2);
}

function painted(x, fill, line, width = 0.22) {
  x.fillStyle = fill;
  x.fill();
  x.strokeStyle = line;
  x.lineWidth = width;
  x.stroke();
}

// --- Containers: told apart by shape, since colour means a side or a rarity here ---

// Width and height, and the lines on top.
const BOXES = {
  shelf: [3.4, 1.5, [[-1.7, 0, 1.7, 0], [-0.6, -0.75, -0.6, 0.75], [0.6, -0.75, 0.6, 0.75]]],
  crate: [2.4, 2.4, [[-1.2, -1.2, 1.2, 1.2], [1.2, -1.2, -1.2, 1.2]]],
  register: [2.5, 2, [[-1.25, 0.2, 1.25, 0.2], [-0.7, -0.4, 0.7, -0.4]]],
  locker: [1.7, 2.9, [[0, -1.45, 0, 1.45], [-0.5, -0.9, -0.5, -0.4], [0.5, -0.9, 0.5, -0.4]]],
  cabinet: [2, 2.7, [[-1, -0.45, 1, -0.45], [-1, 0.45, 1, 0.45]]],
  case: [3.2, 2, [[0, -1, 1, 0], [1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1]]],
  safe: [2.8, 2.8, [[0, -0.8, 0, 0.8], [-0.8, 0, 0.8, 0]]],
  cache: [2.2, 2.2, []],
};

/** A small padlock in the middle of what is locked, on a dark plate that hides the lines of the container. */
function drawPadlock(x) {
  x.fillStyle = INK;
  x.fillRect(-0.72, -0.85, 1.44, 1.7);
  x.beginPath();
  x.moveTo(-0.4, 0);
  x.lineTo(-0.4, -0.3);
  x.arc(0, -0.3, 0.4, Math.PI, 0);
  x.lineTo(0.4, 0);
  x.lineWidth = 0.24;
  x.stroke();
  x.fillStyle = x.strokeStyle;
  x.fillRect(-0.62, -0.1, 1.24, 0.85);
}

/** `state` is 'closed', 'open' or 'away' (out of reach). */
export function drawContainer(x, type, state, locked = false) {
  const [width, height, lines] = BOXES[type];
  const line = { closed: '#d3dbda', open: '#3d4648', away: '#525c5e' }[state];
  x.beginPath();
  x.rect(-width / 2, -height / 2, width, height);
  painted(x, state === 'closed' ? '#22292b' : '#0c0f10', line, 0.24);
  if (type === 'safe') {
    disc(x, 0, 0, 0.8);
    x.stroke();
  }
  x.beginPath();
  if (state === 'open') { // the lid stands beside it
    x.moveTo(-width / 2, -height / 2 - 0.55);
    x.lineTo(width / 2, -height / 2 - 0.9);
  } else {
    for (const [ax, ay, bx, by] of lines) {
      x.moveTo(ax, ay);
      x.lineTo(bx, by);
    }
  }
  x.lineWidth = 0.17;
  x.stroke();
  if (locked && state !== 'open') drawPadlock(x);
}

// --- Guards ---

/** Shoulders, head and a gun of this length. */
function drawPerson(x, main, { gun = 1.6, wide = 1.35, helmet = main } = {}) {
  if (gun) {
    x.fillStyle = '#e4eae9';
    x.fillRect(0.4, 0.35, gun, 0.34);
  }
  x.beginPath();
  x.ellipse(0, 0, 0.78, wide, 0, 0, Math.PI * 2);
  painted(x, INK, main, 0.28);
  disc(x, 0.12, 0, 0.62);
  x.fillStyle = helmet;
  x.fill();
}

function drawShield(x, main, reach, tall) {
  x.beginPath();
  x.moveTo(reach - 0.5, -tall);
  x.quadraticCurveTo(reach + 0.35, 0, reach - 0.5, tall);
  x.strokeStyle = main;
  x.lineWidth = 0.55;
  x.stroke();
}

const GUARD_SHAPES = {
  drone(x, main, now) {
    const tilt = Math.sin(now / 500) * 0.12;
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      disc(x, dx * 0.95, dy * 0.95 + tilt, 0.52);
      x.strokeStyle = main;
      x.lineWidth = 0.16;
      x.stroke();
    }
    shape(x, [0.95, tilt, 0, 0.7 + tilt, -0.8, tilt, 0, -0.7 + tilt]);
    painted(x, '#e9fbff', main);
    disc(x, 0.3, tilt, 0.24);
    x.fillStyle = INK;
    x.fill();
  },
  contractor: (x, main) => drawPerson(x, main, { helmet: '#e9fbff' }),
  shieldc(x, main) {
    drawPerson(x, main, { helmet: '#e9fbff', gun: 1.2 });
    drawShield(x, '#e9fbff', 1.7, 1.5);
  },
  hound(x, main) {
    x.beginPath();
    for (const [leg, out] of [[0.6, 1], [-1, 1], [0.6, -1], [-1, -1]]) {
      x.moveTo(leg, out * 0.4);
      x.lineTo(leg - 0.15, out * 0.95);
      x.lineTo(leg + 0.55, out * 1.15);
    }
    x.moveTo(-1.3, 0);
    x.lineTo(-2.1, 0.35);
    x.strokeStyle = main;
    x.lineWidth = 0.3;
    x.stroke();
    x.beginPath();
    x.rect(-1.4, -0.5, 2.2, 1);
    painted(x, INK, main, 0.26);
    shape(x, [0.7, -0.6, 1.5, -0.4, 2.1, 0, 1.5, 0.4, 0.7, 0.6]);
    painted(x, '#e9fbff', main, 0.2);
  },
  enforcer: (x, main) => drawPerson(x, main),
  riot(x, main) {
    drawPerson(x, main, { wide: 1.55, gun: 1.3 });
    x.fillStyle = main;
    x.fillRect(1.35, -1.6, 0.5, 3.2);
  },
  marksman: (x, main) => drawPerson(x, main, { gun: 2.9, wide: 1.2 }),
  medic(x, main) {
    drawPerson(x, main, { gun: 1.1, helmet: '#edf0ef' });
    x.fillStyle = main;
    x.fillRect(-0.3, -0.12, 0.84, 0.24);
    x.fillRect(0, -0.42, 0.24, 0.84);
  },
};

export const drawGuard = (x, kind, side, now) => GUARD_SHAPES[kind](x, colour(side), now);

/** What is left of a guard: a cross on the floor. */
export function drawDowned(x, side) {
  x.beginPath();
  for (const slope of [1, -1]) {
    x.moveTo(-0.55, -0.55 * slope);
    x.lineTo(0.55, 0.55 * slope);
  }
  x.strokeStyle = colour(side);
  x.lineWidth = 0.24;
  x.stroke();
}

// --- The runner and the exit ---

/** `step` swings the feet and `load` is how full the backpack is, both from 0 to 1. */
export function drawRunner(x, step, load, hurt) {
  const main = colour('lime');
  const swing = Math.sin(step * Math.PI * 2) * 0.75;
  x.fillStyle = '#7f9b17';
  for (const side of [1, -1]) {
    x.beginPath();
    x.ellipse(swing * side, side * 0.6, 0.62, 0.34, 0, 0, Math.PI * 2);
    x.fill();
  }
  const pack = 0.7 + load * 0.9;
  x.beginPath();
  x.rect(-0.45 - pack, -0.95, pack, 1.9);
  painted(x, '#465708', main, 0.18);
  x.fillStyle = '#f4f7ee';
  x.fillRect(0.5, 0.42, 1.9, 0.38);
  x.beginPath();
  x.ellipse(0, 0, 0.85, 1.5, 0, 0, Math.PI * 2);
  painted(x, hurt ? '#ffffff' : main, INK, 0.26);
  disc(x, 0.15, 0, 0.72);
  painted(x, INK, main, 0.2);
  shape(x, [0.75, 0, 0.1, 0.36, 0.1, -0.36]);
  x.fillStyle = main;
  x.fill();
}

export function drawExit(x, now, leaving) {
  const main = colour('lime');
  x.strokeStyle = main;
  x.lineWidth = 0.3;
  x.strokeRect(-2.4, -2.4, 4.8, 4.8);
  x.globalAlpha = leaving ? 0.35 + 0.2 * Math.sin(now / 220) : 0.12;
  x.fillStyle = main;
  x.fillRect(-2.4, -2.4, 4.8, 4.8);
  x.globalAlpha = 1;
  shape(x, [0, -1.4, 1.3, 0.2, 0.5, 0.2, 0.5, 1.4, -0.5, 1.4, -0.5, 0.2, -1.3, 0.2]);
  x.fillStyle = main;
  x.fill();
}
