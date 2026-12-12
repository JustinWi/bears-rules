export const WIDTH = 32;
export const START = 46, GOAL = 6, TD_POINTS = 7;

export function newDrive() {
  return { score: 0, plays: 0, los: START, side: 'offense' };
}

export function yardsToGo(los) {
  return Math.round(los - GOAL);
}

export function afterOffense(drive, { type, y }) {
  if (type === 'touchdown') {
    return { ...drive, score: drive.score + TD_POINTS, los: START, side: 'defense', gained: yardsToGo(drive.los) };
  }
  const los = type === 'down' || type === 'out' ? Math.max(GOAL + 1, Math.min(drive.los, y)) : drive.los;
  return { ...drive, los, gained: yardsToGo(drive.los) - yardsToGo(los) };
}

export function afterDefense(drive, { type }) {
  const score = type === 'scored' ? Math.max(0, drive.score - TD_POINTS) : drive.score;
  return { score, plays: drive.plays, los: START, side: 'offense' };
}
