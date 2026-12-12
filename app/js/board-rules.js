import { TD_POINTS } from './drive.js';

export const MAX_POINTS_PER_PLAY = TD_POINTS;
export const SCORE_VERSION = 2;
export const MAX_PLAYS_PER_DRIVE = 50;
export const BLOCKED = new Set('ASS FUK FUC FCK FUX SEX KKK NIG FAG CUM TIT DIK DIC COK PUS POO PEE WTF STD GAY JEW NAZ HOE SUK SUC VAG XXX KYS DIE FU BS'.split(' '));

export function cleanInitials(s) {
  if (typeof s !== 'string') return null;
  const initials = s.toUpperCase().replace(/[^A-Z]/g, '');
  return /^[A-Z]{2,3}$/.test(initials) && !BLOCKED.has(initials) ? initials : null;
}

export function validSubmission(body) {
  const { initials, score, plays } = body ?? {};
  let error = null;
  if (body?.v !== SCORE_VERSION) error = 'Update the game.';
  else if (!cleanInitials(initials)) error = 'Choose 2 or 3 different initials.';
  else if (!Number.isInteger(plays) || plays < 1 || plays > MAX_PLAYS_PER_DRIVE) error = 'Invalid play count.';
  else if (!Number.isInteger(score) || score < 0 || score > plays * MAX_POINTS_PER_PLAY) error = 'Invalid score.';
  return { ok: error === null, error };
}
