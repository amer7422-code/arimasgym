import { e164ToJid, jidToE164, toE164 } from './phone';
import { foldWord, isStopMessage } from './stop-words';

describe('toE164', () => {
  it('adds the default country code to local numbers', () => {
    expect(toE164('0912345678', '249')).toBe('+249912345678');
    expect(toE164('912 345 678', '249')).toBe('+249912345678');
    expect(toE164('249912345678', '249')).toBe('+249912345678');
  });

  it('keeps an explicit country code', () => {
    expect(toE164('+20 100 123 4567', '249')).toBe('+201001234567');
    expect(toE164('00966501234567', '249')).toBe('+966501234567');
  });

  it('refuses text and impossible lengths', () => {
    expect(toE164('abc', '249')).toBeNull();
    expect(toE164('', '249')).toBeNull();
    expect(toE164('+1234', '249')).toBeNull();
    expect(toE164('+2499123456789012345', '249')).toBeNull();
  });
});

describe('WhatsApp ids', () => {
  it('reads a phone from a user id, with or without a device suffix', () => {
    expect(jidToE164('249912345678@s.whatsapp.net')).toBe('+249912345678');
    expect(jidToE164('249912345678:7@s.whatsapp.net')).toBe('+249912345678');
    expect(jidToE164('120363000000000000@g.us')).toBeNull();
    expect(jidToE164('123456789@lid')).toBeNull();
    expect(jidToE164(undefined)).toBeNull();
  });

  it('writes a user id from E.164', () => {
    expect(e164ToJid('+249912345678')).toBe('249912345678@s.whatsapp.net');
  });
});

describe('stop keywords', () => {
  const keywords = ['إيقاف', 'الغاء', 'stop'];

  it('matches the word alone, across letter forms, case and punctuation', () => {
    expect(isStopMessage('ايقاف', keywords)).toBe(true);
    expect(isStopMessage('  إيقاف! ', keywords)).toBe(true);
    expect(isStopMessage('إلغاء', keywords)).toBe(true);
    expect(isStopMessage('STOP', keywords)).toBe(true);
    expect(foldWord('إِيقَاف')).toBe('ايقاف');
  });

  it('does not match a sentence that contains the word', () => {
    expect(isStopMessage('لا تقم بإيقاف اشتراكي', keywords)).toBe(false);
    expect(isStopMessage('stop please, I want to renew my plan next week', keywords)).toBe(false);
    expect(isStopMessage('', keywords)).toBe(false);
    expect(isStopMessage('!!!', keywords)).toBe(false);
  });
});
