// Numbers and times as text.

export const number = (n) => Math.floor(n).toLocaleString('en-US');
export const money = (n) => `$${number(n)}`;

/** A time left: "1 h 5 min", "12 min" or "0:42". */
export function timeLeft(seconds) {
  const s = Math.ceil(seconds);
  if (s < 60) return `0:${String(s).padStart(2, '0')}`;
  const minutes = Math.ceil(s / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}

/** How long a run has lasted: "3:07". */
export const duration = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
