import { handle, LIMIT, WINDOW_MS } from './handler.js';

export function d1Store(db) {
  const query = (sql, ...args) => db.prepare(sql).bind(...args);
  return {
    countHits: (ip, since) => query('SELECT COUNT(*) AS n FROM hits WHERE ip = ? AND ts > ?', ip, since).first('n'),
    async addHit(ip, ms) {
      // Recheck in the insert statement so concurrent requests share the same limit.
      const result = await query(`INSERT INTO hits(ip, ts) SELECT ?, ?
        WHERE (SELECT COUNT(*) FROM hits WHERE ip = ? AND ts > ?) < ?`, ip, ms, ip, ms - WINDOW_MS, LIMIT).run();
      return result.meta.changes === 1;
    },
    pruneHits: before => query('DELETE FROM hits WHERE ts < ?', before).run(),
    addScore: (initials, score, plays, ms) => query(
      'INSERT INTO scores(initials, score, plays, ts) VALUES (?, ?, ?, ?)', initials, score, plays, ms).run(),
    async top(limit) {
      const { results } = await query(`SELECT initials, score FROM (
        SELECT initials, score, ts, id, ROW_NUMBER() OVER
          (PARTITION BY initials ORDER BY score DESC, ts, id) AS position FROM scores
        ) WHERE position = 1 ORDER BY score DESC, ts, id LIMIT ?`, limit).all();
      return results;
    },
    total: () => db.prepare('SELECT COALESCE(SUM(score), 0) AS total FROM scores').first('total'),
  };
}

export default { fetch: (request, env) => handle(request, env, d1Store(env.DB)) };
