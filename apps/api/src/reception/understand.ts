import type { Language, Service } from '@gahunda/contract';
import { addDays, type Part } from './desk.js';

/** What the visitor asked for so far. Whatever is missing, the receptionist asks for or picks. */
export interface Wish {
  language: Language;
  /** Facts, which need no free time. */
  asks?: 'prices' | 'hours';
  service?: Service;
  day?: string;
  part?: Part;
  /** On the 24-hour clock, like "09:00". */
  time?: string;
}

/** Lower case, without accents, with one kind of apostrophe: people type "apres midi" and "Après-midi". */
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ');

/**
 * Where waiting for an appointment could cost a life. Checked before any model, because a model may miss it. A list
 * misses things too, so the number is also always on the page.
 */
const EMERGENCY =
  /chest pain|can'?t breathe|cannot breathe|not breathing|unconscious|passed out|(heavy|severe|won'?t stop|a lot of) bleeding|bleeding (heavily|a lot)|overdose|suicid|kill myself|douleurs? (a|dans) la poitrine|(ne|n'arrive pas a|peux? pas|peut pas) respire|inconscient|saigne (beaucoup|abondamment)|hemorragie|ntashobora guhumeka|sinshobora guhumeka|guhumeka biramunanira|yataye ubwenge|(kuva|ava|avuye) amaraso menshi|kwiyahura/;
export const isEmergency = (text: string): boolean => EMERGENCY.test(plain(text));

const MARKERS: Record<Language, RegExp> = {
  en: /\b(hello|hi|i|i'd|i'm|the|want|would|like|need|please|for|on|at|is|are|do|you|what|when|how|much|today|tomorrow|morning|afternoon|evening|thanks|(mon|tues|wednes|thurs|fri|satur|sun)day)\b/g,
  fr: /\b(bonjour|bonsoir|salut|je|j'ai|voudrais|veux|vous|pour|une?|le|la|les|des|du|est|et|avec|quand|quel(le)?s?|combien|prix|aujourd'hui|demain|matin|midi|soir|heures?|merci|rendez|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/g,
  rw: /\b(muraho|mwaramutse|mwiriwe|murakoze|ndashaka|nshaka|nifuza|ndifuza|gahunda|ejo|ejobundi|uyu munsi|ku ?wa|cyumweru|saa|gitondo|gicamunsi|umugoroba|nyuma ya|angahe|igiciro|ibiciro|muganga|inkingo|gukingi\w*|mufungura|mufunga|amasaha|ryari|ikibuga|kogosha|gusuka|na|no|ni)\b/g,
};
export function languageOf(messages: readonly string[]): Language {
  const texts = messages.map(plain);
  // The last message that says anything: "9:00" alone is still part of a conversation in French.
  for (const text of texts.toReversed()) {
    const [best] = (['en', 'fr', 'rw'] as const).map((l) => ({ l, found: text.match(MARKERS[l])?.length ?? 0 })).sort((a, b) => b.found - a.found);
    if (best?.found) return best.l;
  }
  return 'en';
}

/** Words that mean a service whose name does not contain them, next to the start of the name they stand for. */
const OTHER_WORDS: readonly [RegExp, string][] = [
  [/\b(inkingo|urukingo|gukingi\w*|kwikingi\w*)\b/, 'vacci'],
  [/\b(muganga|kwivuza|kwisuzumisha|doctor|docteur|medecin)\b/, 'consu'],
  [/\b(haircut|coupe|kogosha|kwiyogoshesha)\b/, 'cut'],
  [/\b(tresses?|gusuka|ibisuko)\b/, 'braid'],
];
/** The first five letters are the same in most languages: "vaccination", "vaccin", "vaccinate". */
const stems = (name: string) => plain(name).split(/[^a-z0-9]+/).filter((w) => w.length >= 3).map((w) => w.slice(0, 5));
function serviceIn(text: string, services: readonly Service[]): Service | undefined {
  const more = OTHER_WORDS.filter(([word]) => word.test(text)).map(([, stem]) => stem);
  return services.find((s) => stems(s.name).some((stem) => more.includes(stem) || new RegExp(`\\b${stem}`).test(text)));
}

/** ISO: Monday first. */
const WEEKDAYS = [/\b(monday|lundi|ku ?wa mbere)\b/, /\b(tuesday|mardi|ku ?wa kabiri)\b/, /\b(wednesday|mercredi|ku ?wa gatatu)\b/, /\b(thursday|jeudi|ku ?wa kane)\b/, /\b(friday|vendredi|ku ?wa gatanu)\b/, /\b(saturday|samedi|ku ?wa gatandatu)\b/, /\b(sunday|dimanche|ku ?cyumweru)\b/];
const MONTHS = ['jan(?:uary|vier)?|mutarama', 'feb(?:ruary)?|fevrier|gashyantare', 'mar(?:ch|s)|werurwe', 'apr(?:il)?|avril|mata', 'may|mai|gicurasi', 'june?|juin|kamena', 'july?|juillet|nyakanga', 'aug(?:ust)?|aout|kanama', 'sept?(?:ember|embre)?|nzeri', 'oct(?:ober|obre)?|ukwakira', 'nov(?:ember|embre)?|ugushyingo', 'dec(?:ember|embre)?|ukuboza'];
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

function dayIn(text: string, today: string): string | undefined {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (iso && !Number.isNaN(Date.parse(iso))) return iso;
  // "Ejo" is tomorrow and yesterday in Kinyarwanda. Nobody books yesterday.
  if (/\b(day after tomorrow|apres-? ?demain|ejobundi)\b/.test(text)) return addDays(today, 2);
  if (/\b(tomorrow|demain|ejo)\b/.test(text)) return addDays(today, 1);
  if (/\b(today|tonight|this (morning|afternoon|evening)|aujourd'? ?hui|ce (matin|soir)|cet apres-? ?midi|uyu munsi)\b/.test(text)) return today;
  const weekday = WEEKDAYS.findIndex((w) => w.test(text)) + 1;
  if (weekday) {
    const ahead = (weekday - weekdayOf(today) + 7) % 7;
    return addDays(today, ahead || (/\b(next|prochain|gitaha|utaha)\b/.test(text) ? 7 : 0));
  }
  const month = MONTHS.findIndex((m) => new RegExp(`\\d\\s+(${m})\\b|\\b(${m})\\s+\\d`).test(text)) + 1;
  const date = month ? text.match(/\b(\d{1,2})(?:st|nd|rd|th|er)?\s+[a-z]{3}|\b[a-z]{3,}\s+(\d{1,2})\b/) : text.match(/\b(?:the|le|tariki(?: ya)?)\s+(\d{1,2})(?:st|nd|rd|th|er)?\b(?!\s?[:h])/);
  const number = Number(date?.[1] ?? date?.[2]);
  if (!number) return undefined;
  return Array.from({ length: 366 }, (_, i) => addDays(today, i)).find((d) => Number(d.slice(8)) === number && (!month || Number(d.slice(5, 7)) === month));
}

function partIn(text: string): Part | undefined {
  if (/\b(evening|tonight|soir|umugoroba|nimugoroba)\b/.test(text)) return 'evening';
  if (/\b(afternoon|apres-? ?midi|gicamunsi|nyuma ya saa sita)\b/.test(text)) return 'afternoon';
  return /\b(morning|matin|gitondo)\b/.test(text) ? 'morning' : undefined;
}

/** Counted from sunrise: "saa moya", hour one, is 07:00. The longer names come first, or "kumi" would hide them. */
const SAA: readonly [string, number][] = [["kumi n'ebyiri", 18], ["kumi n'imwe", 17], ['kumi', 16], ['moya', 7], ['mbiri', 8], ['tatu', 9], ['yine', 10], ['tanu', 11], ['sita', 12], ['saba', 13], ['munani', 14], ['cyenda', 15]];

function timeIn(text: string): string | undefined {
  // "After noon" holds the word for noon in all three languages, and names a part of the day.
  const t = text.replace(/apres-? ?midi|afternoon|nyuma ya saa sita/g, ' ');
  const at = (hour: number, minute = 0) => (hour < 24 && minute < 60 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : undefined);
  const saa = t.match(new RegExp(`\\bsaa (${SAA.map(([name]) => name).join('|')})\\b( n'igice)?`));
  if (saa) {
    let hour = SAA.find(([name]) => name === saa[1])![1];
    if (hour >= 17 && /gitondo/.test(t)) hour -= 12;
    else if (hour <= 10 && /umugoroba|ijoro/.test(t)) hour += 12;
    return at(hour, saa[2] ? 30 : 0);
  }
  if (/\b(noon|midi)\b/.test(t)) return '12:00';
  const half = t.match(/\b(\d{1,2})(?:[:.h](\d{2}))? ?(am|pm)\b/);
  if (half) return at((Number(half[1]) % 12) + (half[3] === 'pm' ? 12 : 0), Number(half[2] ?? 0));
  const clock = t.match(/\b(\d{1,2}) ?[:h] ?(\d{2})\b/) ?? t.match(/\b(\d{1,2}) ?(?:h|heures?|o'clock)\b/) ?? t.match(/\b(?:at|a|vers|around) (\d{1,2})\b/);
  if (!clock) return undefined;
  const hour = Number(clock[1]);
  // "At 3" is in the afternoon: nobody here opens at night.
  return at(hour >= 1 && hour <= 5 && !clock[1]!.startsWith('0') ? hour + 12 : hour, Number(clock[2] ?? 0));
}

/** Reads the visitor's messages from the first to the last. What they say later replaces what they said before. */
export function understand(messages: readonly string[], services: readonly Service[], today: string): Wish {
  const texts = messages.map(plain);
  const last = texts.at(-1) ?? '';
  const wish: Wish = { language: languageOf(messages) };
  for (const text of texts) {
    const [service, day, part, time] = [serviceIn(text, services), dayIn(text, today), partIn(text), timeIn(text)];
    if (service) wish.service = service;
    if (day) wish.day = day;
    if (part || time) [wish.part, wish.time] = [time ? undefined : part, time];
  }
  if (services.length === 1) wish.service = services[0];
  if (/\b(prices?|costs?|how much|prix|combien|coute|tarifs?|igiciro|ibiciro|angahe)\b/.test(last)) wish.asks = 'prices';
  else if (/\b(opening|open|close|hours|horaires?|ouvert|ouvrez|fermez|mufungura|mufunga)\b/.test(last)) wish.asks = 'hours';
  return wish;
}
