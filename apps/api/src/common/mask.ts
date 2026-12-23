/**
 * Takes phone numbers, emails and other long numbers (an identity card, a bank card) out of a text before it leaves for
 * a model or is kept. People write them although nobody asked. Dates and times stay: the receptionist needs those.
 */
export const mask = (text: string): string =>
  text.replace(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/g, '[email]').replace(/\+?\d(?:[\s().-]*\d)+/g, (found) => {
    const digits = found.replace(/^\d{4}-\d{2}-\d{2}(?!\d)/, '').replace(/\D/g, '');
    return digits.length >= 8 ? '[number]' : found;
  });
