// The runner's body, the guns and the gear, each piece as one path.

import { svg } from './dom.js';

// Guns point right, on a 64 by 24 grid. Holes are cut with the even-odd rule.
const GUNS = {
  pistol: 'M18 5h26l2 2v4.5H38V15l-1.5 1.5h-6.7L28.3 22h-7.8l2.5-10.5h-5zM31.3 12v2.6h4.7V12zM22 7v1.2h12V7z',
  mpistol: 'M14 5h30l4 2v4.5h-7L42 22h-5.5l-1-10.5h-5.8L27.5 20H21l2-8.5h-9zM18 7v1.2h3V7zM23 7v1.2h3V7zM28 7v1.2h3V7zM5 6.5h9V8H7v4h7v1.5H5z',
  smg: 'M4 6h13V4.5h20V6h6l1.5 1.5H54v3h-9.5L43 12h-5.5l1 9.5H33L32 12h-6l-2.2 8h-5.6l2-8H17l-2-3H7v7H4zM22 7v1.2h12V7z',
  hsmg: 'M3 5h14l1.5-1.5H42L44 5h12v5.5H45L43.5 13H39l1.5 9.5H33L31.5 13h-5l-2.3 8h-6l2-8H16l-3 4H3zM6 8v5h6l2-3V8zM22 6v1.5h16V6zM47 6.8v1.7h7V6.8z',
  arifle: 'M2 7h12l2-2h24l2 1.5h12v-1h2.5v1H62V10h-7l-1.5 1.5H41l-1.5 1H37l3 9h-6l-3-9h-5L23.8 20h-5.6l2-7.5H15L10 16H2zM18 2.5h16V4H18zM21 7v1.2h15V7zM44 7.8V9h8V7.8z',
  burst: 'M3 5h34l3 2h20v3H46l-2 2H31l-2 8h-6l2-8h-5l-1 9h-7.5l1-9H6l-3-2zM16 2h14v1.5H16zM8 7v2h12V7zM42 8v1h4V8zM48 8v1h4V8z',
  lmg: 'M2 6h12l2-2h26v2h9V4.8h2V6h9v2.8h-9v1.7H42V13h-3v8.5H24V13h-1.5l-2 7h-5.6l1.6-7H13l-4 3H2zM18 1.5h14V3H18zM27 15v4.5h9V15zM20 6v1.5h18V6zM44 10.5h1.8l4 10H48zM42 10.5h1.8l-3 10H39z',
  hcannon: 'M16 3h28l3 2.5V12h-9v3.2L36 17h-6.5L28 22.5h-8.5L22.5 12H16zM31 12.5v2.7h4.8v-2.7zM20 5v1.5h22V5zM34 8v2h10V8z',
  brifle: 'M2 6h11l3-2h24l1.5 2H53l1-1.5h7V10h-7l-1-1.2H41.5L40 12h-4.5l1 7h-7l-1-7H25l-2.5 8h-5.7l2-8H14l-5 4H2zM5 8.5v4h3l4-2.5V8.5zM19 1.5h15V3H19zM21 6v1.5h16V6z',
  sniper: 'M1 7h11l3-1.5h16L33 7h23V5.5h6v5h-6V9H33l-1.5 2.5H29l.6 5H24l-.6-5h-2.2L19 19h-5.5l1.5-7.5h-3L6 15.5H1zM14 1h19v3H14zM18 4h2v1.5h-2zM27 4h2v1.5h-2zM41 9h1.6l3.5 10h-1.7zM39 9h1.6l-2.5 10h-1.7z',
  pump: 'M2 9l14-3h11V5h34v2.5H46V8h13v2H46v2.5H32V11h-5l-1.5 1.5H22L20 19h-5.5l1.5-7-3-.5L2 16zM34 8.8v1h10v-1z',
  ashotgun: 'M2 7h13l2-2.5h20V6h24v2.5H48V10h11v1.8H48V13H38.5l1 .5a6 6 0 1 1-8 0l1-.5h-6L24 20.5h-6l2-7.5h-5l-5 3.5H2zM35.5 15.5a3 3 0 1 0 .1 0zM20 7v1.5h14V7z',
  lpistol: 'M17 5l3-2h17l2 2h9v1.5h-7V9h7v1.5h-9l-1 1.5h-5v2.5L31.5 16H29l-1.5 5.5h-7.3L23 12h-6zM22 5.5v3h3v-3zM27 5.5v3h3v-3zM32 5.5v3h3v-3z',
  lrifle: 'M2 6h13l3-2.5h22L42.5 6H61v1.5H44V9h17v1.5H42.5L40 13H28l-2.5 7.5h-5.8l2-7.5H15l-4 3H2zM21 6v4h3V6zM26 6v4h3V6zM31 6v4h3V6zM36 6v4h3V6zM5 8.5v4.5h4.5l3-2.5v-2z',
  beam: 'M2 5h12l4 3h6l3-5h14l3 3h12l2-2h4v2.5l-2 1V9l2 1v2.5h-4l-2-2H44l-3 3H27l-1-1.5L23.5 20h-6l2.5-8h-4l-4 3H2zM34 4.8a3.5 3.5 0 1 0 .1 0zM34 6.8a1.5 1.5 0 1 1-.1 0zM5 7.5v5h5l3-2-3-3z',
  rail: 'M1 6h13l2-2h46v3H30v3h32v3H34l-1.5 2H27l-2 6h-6l2-7.5h-4L12 17H1zM18 6v5h9V6zM34 7h2v3h-2zM41 7h2v3h-2zM48 7h2v3h-2zM55 7h2v3h-2zM4 9v5h6l4-3V9z',
};

// Gear is drawn as strokes on a 24 by 24 grid. It gets heavier with size.
const GEAR = {
  helmet1: 'M5 14a7 7 0 0 1 14 0v2H5zM5 16l1 3',
  helmet2: 'M4 14a8 8 0 0 1 16 0v5h-3v-4H7v4H4zM7 15h10M12 6v4',
  helmet3: 'M4 13a8 8 0 0 1 16 0v7l-4 1.5H8L4 20zM7 12h10v4H7zM10 19h4M12 5v4',
  armor1: 'M8 4v3l-2 2v10h12V9l-2-2V4M8 6h8M9 13h6',
  armor2: 'M7 3h3l2 3 2-3h3l2 5v12H5V8zM5 12h14M5 16h14M12 12v8',
  armor3: 'M8 3h3l1 2 1-2h3l1 4 4 2-1 6-3-1v7H7v-7l-3 1-1-6 4-2zM7 11h10M7 15h10M12 11v10',
  rig1: 'M8 4v9M16 4v9M5 13h14v6H5zM12 13v6',
  rig2: 'M7 3v7M17 3v7M4 10h16v10H4zM9.3 10v10M14.7 10v10M4 13h16',
  rig3: 'M7 2v5M17 2v5M4 7h16v14H4zM4 14h16M9.3 7v14M14.7 7v14M4 9.5h16M4 16.5h16',
  backpack1: 'M8 8h8l1 11H7zM10 8V5h4v3M9 13h6',
  backpack2: 'M7 7h10l1 13H6zM9.5 7V4h5v3M8 12h8v4H8zM6 14H4v4h2M18 14h2v4h-2',
  backpack3: 'M6 8h12v13H6zM7 3h10v5H7zM8 12h8v5H8zM6 11H3v8h3M18 11h3v8h-3M10 3v5M14 3v5',
  boots1: 'M8 5h5v8l6 2.5V18H7zM7 15h6',
  boots2: 'M7 3h6v9l6 2.5V19H6zM6 16.5h13M7 6h6M7 9h6',
  boots3: 'M6 2h8v9l6 2.5V21H5v-4zM5 17h15M6 5h8M6 8h8M9 17v4M13 17v4M17 17v4',
  tool1: 'M5 21L17 6c1.2-1.5 1-3-.5-3.5M17 6c1.6-.8 3 0 3.5 1.5M5 21l-2-1.5L14.5 4.8',
  tool2: 'M4 20l3-3 10-10 2.5-.5M7 17l-1.5-1.5M9 21l3-3 8-8-.5-2.5M4 9a3 3 0 1 1 5.9.8L13 13',
  tool3: 'M3 14h8v7H3zM11 15.5l3-1.5V9M14 14a5.5 5.5 0 1 0-3-5M14.5 3.5v11M9 9h11M5 17h4',
};

const gunArt = (id) => svg('0 0 64 24', `<path fill-rule="evenodd" d="${GUNS[id]}"/>`, 'gun-art');
const gearArt = (id) => svg('0 0 24 24', `<path d="${GEAR[id]}"/>`, 'icon');
export const equipmentArt = (id) => (GUNS[id] ? gunArt(id) : gearArt(id));

const crops = new Map(); // id to the viewBox that fits its drawing

/** The picture of something with the empty edges cut off, so that it fills the squares it takes. */
export function cropped(id, art) {
  if (!crops.has(id)) {
    const probe = art.cloneNode(true);
    probe.style.cssText = 'position: fixed; visibility: hidden';
    document.body.append(probe);
    const { x, y, width, height } = probe.getBBox();
    probe.remove();
    const edge = GUNS[id] ? 0 : 1; // half the width of a line, which the box leaves out
    crops.set(id, [x - edge, y - edge, width + 2 * edge, height + 2 * edge].map((n) => n.toFixed(1)).join(' '));
  }
  art.setAttribute('viewBox', crops.get(id));
  return art;
}

// The runner from the front, on a 120 by 224 grid, so their right arm is on the left.
export const BODY = {
  viewBox: '0 0 120 224',
  parts: {
    head: 'M52 4h16l6 8-1 13-6 9H53l-6-9-1-13z',
    chest: 'M52 37h16l17 6 4 12-5 29H36l-5-29 4-12z',
    stomach: 'M36.5 87h47l-2 14 4.5 19H34l4.5-19z',
    armR: 'M32 45l-9 5-6 24-3 6-4 30 3 11h7l3-11 5-27 6-17z',
    armL: 'M88 45l9 5 6 24 3 6 4 30-3 11h-7l-3-11-5-27-6-17z',
    legR: 'M34 123h24.5l-1 32-3 11-2 42 1 10H36l1.5-10-3.5-42 1-11-3-20z',
    legL: 'M86 123H61.5l1 32 3 11 2 42-1 10H84l-1.5-10 3.5-42-1-11 3-20z',
  },
};
