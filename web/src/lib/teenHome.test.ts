import { describe, expect, it } from 'vitest';
import { emptyProgress } from './learning';
import { courseReviewCount, TEEN_DAILY_STAR_GOAL } from './teenHome';
import { bandName, choiceOfBand } from './bandChoice';

describe('courseReviewCount', () => {
  it('is 0 for an empty record and for no list', () => {
    expect(courseReviewCount(emptyProgress())).toBe(0);
    expect(courseReviewCount({ ...emptyProgress(), courseReview: [] })).toBe(0);
  });
  it('counts the saved review word ids', () => {
    expect(courseReviewCount({ ...emptyProgress(), courseReview: ['mb1-w01', 'mb1-w02'] })).toBe(2);
  });
});

describe('band choice names', () => {
  it('maps every elementary grade to one button and the rest to themselves', () => {
    expect(choiceOfBand('elem-1')).toBe('elem');
    expect(choiceOfBand('elem-6')).toBe('elem');
    expect(choiceOfBand('middle')).toBe('middle');
    expect(bandName('high')).toBe('고등');
    expect(bandName('adult')).toBe('성인');
    expect(bandName('elem-4')).toBe('초등');
  });
  it('the daily goal is one round of 3 stars', () => {
    expect(TEEN_DAILY_STAR_GOAL).toBe(3);
  });
});
