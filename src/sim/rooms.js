// Inner rooms: closed parts of an area with a door that the area's pieces open.

import { MAPS } from '../data/maps.js';

/** A room's entry in the map data, by its id, or undefined if the run's map has no such room. */
export const roomData = ({ map }, wanted) => MAPS[map].areas.flatMap(({ rooms }) => rooms).find(({ id }) => id === wanted);

/** How many pieces the runner still has to find for a room. Runs saved before rooms have no `pieces`. */
export const missing = (run, id) => Math.max(0, roomData(run, id).need - (run.pieces?.[id] ?? 0));

/** Whether a container or guard group is on the area's floor and not in an inner room. */
export const isOutside = ({ room }) => room === undefined;
