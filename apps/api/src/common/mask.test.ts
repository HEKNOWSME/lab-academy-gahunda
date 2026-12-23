/** @module-tag lab28 */
import { expect, it } from 'vitest';
import { mask } from './mask.js';

it.each([
  ['Call me on 0788 123 456 please', 'Call me on [number] please'],
  ['+250 (788) 123-456', '[number]'],
  ['ID 1 1990 8 0012345 0 12', 'ID [number]'],
  ['write to grace.m+x@ineza.example.', 'write to [email]'],
])('takes the personal part out of %j', (text, masked) => expect(mask(text)).toBe(masked));

it.each(['On 2027-01-05 at 09:00', '2027-01-05 09:30', 'le 5 janvier à 14h30', 'Between 08:00 and 12:00', 'A cut for 8 000 RWF'])('leaves %j alone', (text) => expect(mask(text)).toBe(text));
