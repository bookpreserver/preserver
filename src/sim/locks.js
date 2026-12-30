// Locked containers: which ones the runner can open. The rules leave the others out wherever they ask what is still to do.

/** Whether the runner's tool opens the container, or it needs none. Runs saved before locks have no `opens`. */
export const canOpen = ({ stats }, { locked, type }) => !locked || (stats.opens ?? []).includes(type);

/** Whether the container is still closed and the runner can open it. */
export const isToOpen = (run, container) => !container.open && canOpen(run, container);
