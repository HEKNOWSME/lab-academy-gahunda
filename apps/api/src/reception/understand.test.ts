/** @module-tag lab28 */
import type { Service } from '@gahunda/contract';
import { describe, expect, it } from 'vitest';
import { isEmergency, understand } from './understand.js';

const service = (name: string): Service => ({ id: '00000000-0000-4000-8000-000000000000', name, minutes: 30, price: { amount: 1, currency: 'RWF' }, deposit: null });
const CLINIC = [service('Consultation'), service('Vaccination')];
/** Today is Monday 4 January 2027. */
const wish = (...messages: string[]) => {
  const { service, ...rest } = understand(messages, CLINIC, '2027-01-04');
  return { ...rest, service: service?.name };
};

describe('one message', () => {
  it.each([
    ['I need a vaccination tomorrow morning', { language: 'en', service: 'Vaccination', day: '2027-01-05', part: 'morning' }],
    ['A doctor on Friday at 3 please', { language: 'en', service: 'Consultation', day: '2027-01-08', time: '15:00' }],
    ['consultation the day after tomorrow, 9:30am', { language: 'en', service: 'Consultation', day: '2027-01-06', time: '09:30' }],
    ['Can I come on January 7 in the afternoon?', { language: 'en', day: '2027-01-07', part: 'afternoon' }],
    ['Je voudrais un vaccin demain après-midi', { language: 'fr', service: 'Vaccination', day: '2027-01-05', part: 'afternoon' }],
    ['Un rendez-vous avec le médecin jeudi à 9h30', { language: 'fr', service: 'Consultation', day: '2027-01-07', time: '09:30' }],
    ['Une consultation le 8 à 14 h', { language: 'fr', service: 'Consultation', day: '2027-01-08', time: '14:00' }],
    ['Ndashaka gukingiza umwana ejo mu gitondo', { language: 'rw', service: 'Vaccination', day: '2027-01-05', part: 'morning' }],
    ['Nshaka kubonana na muganga ku wa gatanu saa tatu', { language: 'rw', service: 'Consultation', day: '2027-01-08', time: '09:00' }],
    ["Muganga ejobundi saa munani n'igice", { language: 'rw', service: 'Consultation', day: '2027-01-06', time: '14:30' }],
    ['Inkingo uyu munsi nyuma ya saa sita', { language: 'rw', service: 'Vaccination', day: '2027-01-04', part: 'afternoon' }],
    ['Ku wa gatandatu', { language: 'rw', day: '2027-01-09' }],
    ['How much is a consultation?', { language: 'en', service: 'Consultation', asks: 'prices' }],
    ['Vous êtes ouvert le samedi ?', { language: 'fr', day: '2027-01-09', asks: 'hours' }],
    ['Ni angahe?', { language: 'rw', asks: 'prices' }],
  ] as const)('%s', (text, expected) => expect(wish(text)).toEqual({ service: undefined, ...expected }));

  it('counts Kinyarwanda hours from sunrise', () => {
    expect(['moya', 'sita', 'saba', 'kumi', "kumi n'imwe"].map((n) => wish(`saa ${n}`).time)).toEqual(['07:00', '12:00', '13:00', '16:00', '17:00']);
    expect(wish("saa mbiri z'umugoroba").time).toBe('20:00');
  });

  it('takes a weekday as the next one, and today as today', () => {
    expect(wish('on Monday').day).toBe('2027-01-04');
    expect(wish('next Monday').day).toBe('2027-01-11');
  });

  it('makes no time out of numbers that are none', () => {
    expect(wish('I have 2 children of 5 and 7').time).toBeUndefined();
    expect(wish('at 27:80').time).toBeUndefined();
  });
});

it('remembers what was said before, and lets the last word win', () => {
  expect(wish('Je voudrais une consultation demain à 9h', 'Plutôt vendredi')).toEqual({ language: 'fr', service: 'Consultation', day: '2027-01-08', time: '09:00' });
  expect(wish('Je voudrais une consultation demain à 9h', "Non, l'après-midi")).toMatchObject({ day: '2027-01-05', part: 'afternoon', time: undefined });
  // A bare answer does not change the language.
  expect(wish('Bonjour, je voudrais un vaccin', '10:00')).toMatchObject({ language: 'fr', time: '10:00' });
});

it.each(['My father has chest pain', "She can’t breathe!", 'Mon mari est inconscient', "J'ai une douleur à la poitrine", 'Umwana ntashobora guhumeka', 'Yataye ubwenge'])('hears an emergency in %j', (text) => expect(isEmergency(text)).toBe(true));
it.each(['I need a chest X-ray', 'Un vaccin contre la grippe', 'Ndashaka gukingiza umwana'])('hears none in %j', (text) => expect(isEmergency(text)).toBe(false));
