// The leaderboards: the best rounds on this device (localStorage), one board per course, highest
// score first. (Scores kept before there were courses were all on the Meadow Range.)

const KEY = 'archery.leaderboard';
const NAME_KEY = 'archery.lastName';
export const BOARD_SIZE = 10;
const FIRST_COURSE = 'meadow';

/** Every entry kept: [{ course, name, score, hits, total, arrows, bullseyes, timeLeft, aim, date }]. */
function loadAll() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.map((e) => (e.course ? e : { ...e, course: FIRST_COURSE })) : [];
  } catch {
    return [];
  }
}

/** Course `course`'s board, best first. */
export const loadBoard = (course) => loadAll().filter((e) => e.course === course);

/** Whether a round scoring `score` on `course` makes its board. */
export function makesBoard(score, course) {
  const board = loadBoard(course);
  return score > 0 && (board.length < BOARD_SIZE || score > board.at(-1).score);
}

/** Adds `entry` (with its `course`) and keeps the best BOARD_SIZE of that course. Returns its place (0-based), or -1. */
export function addToBoard(entry) {
  const all = loadAll();
  const board = [...all.filter((e) => e.course === entry.course), entry].sort((a, b) => b.score - a.score || a.date - b.date).slice(0, BOARD_SIZE);
  localStorage.setItem(KEY, JSON.stringify([...all.filter((e) => e.course !== entry.course), ...board]));
  if (entry.name) localStorage.setItem(NAME_KEY, entry.name);
  return board.indexOf(entry);
}

/** Every board cleared. */
export const clearBoard = () => localStorage.removeItem(KEY);
export const lastName = () => localStorage.getItem(NAME_KEY) || 'Archer';
