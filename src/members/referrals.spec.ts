import { inviteCodePng } from '../whatsapp/member-code';
import { INVITE_CODE_PATTERN, newInviteCode } from './referrals';

describe('invite a friend codes (REF-001)', () => {
  it('makes codes that match the pattern and avoid look-alike characters', () => {
    const codes = new Set(Array.from({ length: 200 }, () => newInviteCode()));
    expect(codes.size).toBeGreaterThan(195);
    for (const code of codes) {
      expect(code).toMatch(INVITE_CODE_PATTERN);
      expect(code.slice(4)).not.toMatch(/[IO01]/);
    }
  });

  it('draws the pass as a PNG and refuses anything that is not an invitation code', async () => {
    const png = await inviteCodePng('INV-ABCD2345');
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    await expect(inviteCodePng('1025')).rejects.toThrow('INV-');
    await expect(inviteCodePng('INV-ABCD234O')).rejects.toThrow();
  });
});
