// Lab 14: many people insert the same slot at once, first with only the exclusion constraint, then with the
// resource row locked first. Both end with one booking; look at the time.
//   node bench/race.mjs [rivals] [rounds]
// Each insert writes its row and then waits for the others, so rivals can wait for each other in a circle:
// a deadlock (40P01), which Postgres only looks for after a second.
import 'dotenv/config';
import pg from 'pg';

const url = new URL(process.env.DIRECT_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Only on your own computer');
const RIVALS = Number(process.argv[2] ?? 10);
const ROUNDS = Number(process.argv[3] ?? 2);
const pool = new pg.Pool({ connectionString: url.href, max: RIVALS });
await pool.query(`CREATE EXTENSION IF NOT EXISTS btree_gist; DROP TABLE IF EXISTS bench_bookings; DROP TABLE IF EXISTS bench_resources;
  CREATE TABLE bench_resources (id int PRIMARY KEY); INSERT INTO bench_resources VALUES (1);
  CREATE TABLE bench_bookings (r int REFERENCES bench_resources, s tstzrange, EXCLUDE USING gist (r WITH =, s WITH &&))`);
await Promise.all(Array.from({ length: RIVALS }, () => pool.query('SELECT 1')));
for (const lock of [false, true]) {
  const codes = {};
  const times = [];
  for (let round = 0; round < ROUNDS; round++) {
    await pool.query('TRUNCATE bench_bookings');
    const t = performance.now();
    await Promise.all(
      Array.from({ length: RIVALS }, async () => {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          if (lock) await c.query('SELECT id FROM bench_resources WHERE id = 1 FOR NO KEY UPDATE');
          await c.query("INSERT INTO bench_bookings VALUES (1, '[2027-01-05 07:00Z, 2027-01-05 08:00Z)')");
          await c.query('COMMIT');
          codes.booked = (codes.booked ?? 0) + 1;
        } catch (e) {
          codes[e.code] = (codes[e.code] ?? 0) + 1;
          await c.query('ROLLBACK');
        } finally {
          c.release();
        }
      }),
    );
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  console.log(lock ? 'lock first     ' : 'constraint only', JSON.stringify(codes), `median ${Math.round(times[Math.floor(ROUNDS / 2)])} ms, slowest ${Math.round(times[ROUNDS - 1])} ms for ${RIVALS} rivals`);
}
await pool.query('DROP TABLE bench_bookings; DROP TABLE bench_resources');
await pool.end();
