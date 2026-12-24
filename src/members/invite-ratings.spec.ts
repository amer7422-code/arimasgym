import { defaultDelayMinutes } from '../whatsapp/automations.service';
import { newRatingToken, RATING_TOKEN_PATTERN, ratingLink } from './invite-ratings.service';

// SUB-INVITES-02: the guest's rating link.
describe('invite rating link', () => {
  it('makes a token the page accepts, and a link on the club site', () => {
    const token = newRatingToken();
    expect(token).toMatch(RATING_TOKEN_PATTERN);
    expect(newRatingToken()).not.toBe(token);
    expect(ratingLink(['https://arimasgym.com', 'https://www.arimasgym.com'], token)).toBe(`https://arimasgym.com/#/rate/${token}`);
    expect(ratingLink([], token)).toBeNull();
  });

  it('waits two hours before the rating message, ten minutes for the others', () => {
    expect(defaultDelayMinutes('INVITE_RATING')).toBe(120);
    expect(defaultDelayMinutes('INVITE_CREATED')).toBe(10);
    expect(defaultDelayMinutes('MEMBER_CREATED')).toBe(10);
  });
});
