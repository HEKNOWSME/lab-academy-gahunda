import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { SEED_PASSWORD, seed } from './seed-data.js';

const url = new URL(process.env.DIRECT_URL ?? '');
// The seed deletes everything first: only ever on this computer.
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error(`Not seeding ${url.hostname}: the seed replaces all data`);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
await seed(prisma);
await prisma.$disconnect();
console.log(`Three businesses are ready. Everyone signs in with "${SEED_PASSWORD}", for example grace@ineza.example.`);
