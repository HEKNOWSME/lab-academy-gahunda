import 'dotenv/config';
import { Client } from 'pg';

/** Prints the questions whose answer did not help, ready to go into cases.json. What a good answer has is for a person to write. */
const client = new Client({ connectionString: process.env.DIRECT_URL });
await client.connect();
const { rows } = await client.query<{ slug: string; question: string }>(
  'SELECT b.slug, a.question FROM assistant_answers a JOIN businesses b ON b.id = a.business_id WHERE a.question IS NOT NULL ORDER BY a.created_at DESC LIMIT 50',
);
await client.end();
console.log(JSON.stringify(rows.map(({ slug, question }) => ({ name: question.slice(0, 60), business: slug, messages: [question], expect: {} })), null, 2));
