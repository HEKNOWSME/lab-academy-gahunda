import 'dotenv/config';
import { Client, escapeLiteral } from 'pg';

/**
 * Lets the API's own role sign in, with the name and password of DATABASE_URL. Runs after every migration.
 * The migration makes the role and says what it may do; a password has no place in a file that is in git.
 */
const app = new URL(process.env.DATABASE_URL ?? '');
const owner = process.env.DIRECT_URL;
// Some poolers write the project behind the name: gahunda_app.abcdef.
if (app.username.split('.')[0] !== 'gahunda_app') throw new Error('DATABASE_URL must sign in as gahunda_app: the owner of the tables is not held by Row-Level Security');
if (!owner) throw new Error('Set DIRECT_URL to the owner of the database: it runs the migrations');
const client = new Client({ connectionString: owner });
await client.connect();
await client.query(`ALTER ROLE gahunda_app LOGIN PASSWORD ${escapeLiteral(decodeURIComponent(app.password))}`);
await client.end();
console.log('gahunda_app can sign in.');
