import type { Business, Language } from '@gahunda/contract';
import { formatMoney } from '@gahunda/kit';

const LOCALES: Record<Language, string> = { en: 'en-GB', fr: 'fr-FR', rw: 'rw-RW' };
/** Francs are written as on the page: "RF 5,000". */
const MONEY: Record<Language, string> = { en: 'en-RW', fr: 'fr-RW', rw: 'rw-RW' };
/** 4 January 2027 was a Monday. */
const weekdayName = (weekday: number, language: Language) => new Intl.DateTimeFormat(LOCALES[language], { timeZone: 'UTC', weekday: 'long' }).format(Date.UTC(2027, 0, 3 + weekday));

export function dayText(day: string, language: Language): string {
  const date = new Date(`${day}T00:00:00Z`);
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALES[language], { timeZone: 'UTC', ...options }).format(date);
  if (language !== 'rw') return format({ weekday: 'long', day: 'numeric', month: 'long' });
  // JavaScript's own order for Kinyarwanda is "Mutarama 5, Kuwa kabiri", which nobody says.
  return `${format({ weekday: 'long' }).toLowerCase()} tariki ya ${date.getUTCDate()} ${format({ month: 'long' })}`;
}

export const pricesText = (business: Business, language: Language): string =>
  business.services.map((s) => `${s.name}: ${formatMoney(s.price, MONEY[language])}, ${s.minutes} min${s.deposit ? ` (${PHRASES[language].deposit} ${formatMoney(s.deposit, MONEY[language])})` : ''}`).join('\n');

/** Days with the same hours stand together: "Monday – Friday: 08:00–12:00, 13:00–17:00". */
export function hoursText(business: Business, language: Language): string {
  const lines: { from: number; to: number; hours: string }[] = [];
  for (let weekday = 1; weekday <= 7; weekday++) {
    const hours = business.hours.filter((h) => h.weekday === weekday).map((h) => `${h.opens}–${h.closes}`).join(', ');
    const before = lines.at(-1);
    if (before?.hours === hours) before.to = weekday;
    else lines.push({ from: weekday, to: weekday, hours });
  }
  const name = (weekday: number) => weekdayName(weekday, language);
  return lines.map(({ from, to, hours }) => `${name(from)}${to > from ? ` – ${name(to)}` : ''}: ${hours || PHRASES[language].closed}`).join('\n');
}

interface Phrases {
  emergency: string;
  which: string;
  free: (service: string, day: string) => string;
  otherwise: (service: string, day: string) => string;
  nothing: (service: string, days: number) => string;
  outside: (from: string, to: string) => string;
  more: string;
  closed: string;
  deposit: string;
}

/** What the rules say. A native speaker should read a language's lines before a real business uses them. */
export const PHRASES: Record<Language, Phrases> = {
  en: {
    emergency: 'This sounds urgent. Call 912 now, or go to the nearest hospital. Do not wait for an appointment.',
    which: 'What would you like to book?',
    free: (service, day) => `${service}, ${day}: these times are free. Choose one to finish your booking.`,
    otherwise: (service, day) => `That time is not free. The nearest for ${service}: ${day}. Choose one to finish your booking.`,
    nothing: (service, days) => `Nothing is free for ${service} in the next ${days} days. Please try again tomorrow.`,
    outside: (from, to) => `You can book from ${from} to ${to}. Which day suits you?`,
    more: 'Tell me which service and which day, and I will look for a free time.',
    closed: 'closed',
    deposit: 'deposit',
  },
  fr: {
    emergency: "Cela semble urgent. Appelez le 912 maintenant ou allez à l'hôpital le plus proche. N'attendez pas un rendez-vous.",
    which: 'Que souhaitez-vous réserver ?',
    free: (service, day) => `${service}, ${day} : ces heures sont libres. Choisissez-en une pour terminer la réservation.`,
    otherwise: (service, day) => `Cette heure n'est pas libre. Au plus proche pour ${service} : ${day}. Choisissez une heure pour terminer la réservation.`,
    nothing: (service, days) => `Rien n'est libre pour ${service} dans les ${days} prochains jours. Réessayez demain.`,
    outside: (from, to) => `Vous pouvez réserver du ${from} au ${to}. Quel jour vous convient ?`,
    more: 'Dites-moi quel service et quel jour, et je cherche une heure libre.',
    closed: 'fermé',
    deposit: 'acompte',
  },
  rw: {
    emergency: 'Ibi birihutirwa. Hamagara 912 nonaha, cyangwa ujye ku bitaro bikwegereye. Ntutegereze gahunda.',
    which: 'Urifuza gufata gahunda ya iki?',
    free: (service, day) => `${service}, ${day}: aya masaha arahari. Hitamo imwe urangize gufata gahunda.`,
    otherwise: (service, day) => `Iyo saha ntiboneka. Amasaha ari hafi ya ${service}: ${day}. Hitamo imwe urangize gufata gahunda.`,
    nothing: (service, days) => `Nta mwanya wa ${service} uhari mu minsi ${days} iri imbere. Ongera ugerageze ejo.`,
    outside: (from, to) => `Ushobora gufata gahunda kuva ${from} kugeza ${to}. Ni uwuhe munsi ukubereye?`,
    more: 'Mbwira serivisi n’umunsi wifuza, ngushakire isaha.',
    closed: 'harafunze',
    deposit: 'avansi',
  },
};
