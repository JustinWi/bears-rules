import { BOARD_URL } from '../config.js';
import { cleanInitials, SCORE_VERSION } from './board-rules.js';

const empty = () => ({ top: [], total: 0 });
const key = 'bears.board.v2';

function isBoard(board) {
  return Number.isSafeInteger(board?.total) && board.total >= 0 && Array.isArray(board.top) &&
    board.top.length <= 10 && board.top.every(row => typeof row?.initials === 'string' &&
      cleanInitials(row.initials) === row.initials && Number.isInteger(row.score) && row.score >= 0);
}

export function localBoard(storage) {
  try {
    const board = JSON.parse(storage.getItem(key));
    return isBoard(board) ? board : empty();
  }
  catch { return empty(); }
}

export function recordLocal(storage, { initials, score }) {
  const board = localBoard(storage);
  const previous = board.top.find(row => row.initials === initials);
  if (!previous || previous.score < score) {
    board.top = board.top.filter(row => row.initials !== initials);
    board.top.push({ initials, score });
    board.top.sort((a, b) => b.score - a.score);
    board.top = board.top.slice(0, 10);
  }
  board.total += score;
  storage.setItem(key, JSON.stringify(board));
  return board;
}

export async function fetchBoard(storage, submission, boardUrl = BOARD_URL) {
  const local = submission ? recordLocal(storage, submission) : localBoard(storage);
  if (boardUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const url = boardUrl.replace(/\/$/, '') + (submission ? '/score' : '/board');
      const response = await fetch(url, {
        method: submission ? 'POST' : 'GET', credentials: 'omit', signal: controller.signal,
        headers: submission ? { 'Content-Type': 'application/json' } : {},
        body: submission && JSON.stringify({ ...submission, v: SCORE_VERSION }),
      });
      if (!response.ok) throw new Error('Board unavailable');
      const board = await response.json();
      if (!isBoard(board)) throw new Error('Invalid board');
      return { ...board, offline: false };
    } catch {
      // Each completed drive already contributed to this device's board.
    } finally { clearTimeout(timeout); }
  }
  return { ...local, offline: true };
}
