// WA-002: an incoming message that is exactly a stop keyword withdraws the sender's consent.
// Arabic letter forms that people type interchangeably are folded (أ إ آ → ا, ة → ه, ى → ي), diacritics and
// tatweel are dropped, Latin letters are lower-cased, and surrounding punctuation is ignored.

// Same list as the whatsapp_settings.stop_keywords column default.
export const DEFAULT_STOP_KEYWORDS: readonly string[] = ['إيقاف', 'ايقاف', 'الغاء', 'إلغاء', 'stop'];

const DIACRITICS = /[ً-ْٰـ]/g;

export function foldWord(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(DIACRITICS, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, '')
    .replace(/\s+/g, ' ');
}

export function isStopMessage(text: string, keywords: readonly string[]): boolean {
  if (text.length > 40) return false;
  const folded = foldWord(text);
  if (folded.length === 0) return false;
  return keywords.some((keyword) => foldWord(keyword) === folded);
}
