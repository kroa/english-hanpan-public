// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DECOR_CATALOG } from '../data/decorSource';
import { grantDecor, nextStarGift } from '../lib/decor';
import { emptyProgress } from '../lib/learning';
import { NextGiftLine } from './NextGiftLine';

afterEach(cleanup);

const crown = DECOR_CATALOG.find((d) => d.id === 'head-crown');
const ribbon = DECOR_CATALOG.find((d) => d.id === 'head-ribbon');
if (!crown || !ribbon) throw new Error('missing catalog items');

describe('NextGiftLine', () => {
  it('1-2학년: shows individual star slots when goal span is 10 or less', () => {
    render(<NextGiftLine gift={{ item: ribbon, from: 0, to: 10, starsLeft: 4 }} stars={6} band="1-2" />);
    const stars = screen.getByTestId('closet-gift-stars');
    expect(stars.getAttribute('data-count')).toBe('10');
    expect(stars.getAttribute('data-filled')).toBe('6');
    expect(screen.queryByTestId('closet-gift-meter')).toBeNull();
    expect(screen.queryByTestId('closet-gift-left')).toBeNull();
  });

  it('1-2학년: switches to the 5-part ticked progress bar when goal span is 11 or more', () => {
    render(<NextGiftLine gift={{ item: crown, from: 370, to: 450, starsLeft: 40 }} stars={410} band="1-2" />);
    const meter = screen.getByTestId('closet-gift-meter');
    expect(meter.querySelectorAll('.closet-gift-tick')).toHaveLength(4);
    expect(screen.queryByTestId('closet-gift-stars')).toBeNull();
    expect(screen.queryByTestId('closet-gift-left')).toBeNull();
  });

  it('3-4학년 & 5-6학년: shows the numeric remaining stars text', () => {
    render(<NextGiftLine gift={{ item: crown, from: 430, to: 520, starsLeft: 40 }} stars={480} band="3-4" />);
    expect(screen.getByTestId('closet-gift-left').textContent).toBe('별 40개 더');
  });

  it('V3-3: step 20 moves to step 21 and step 25 completion shows all-collected praise', () => {
    const now = new Date('2026-12-06T03:00:00Z');
    const at20 = grantDecor({ ...emptyProgress(), stars: 370 }, '1-2', DECOR_CATALOG, now).progress;
    const gift21 = nextStarGift(at20, '1-2', DECOR_CATALOG);
    expect(gift21?.item.id).toBe('head-crown');
    render(<NextGiftLine gift={gift21} stars={370} band="1-2" />);
    expect(screen.getByTestId('closet-gift').getAttribute('data-done')).toBe('false');
    expect(screen.getByTestId('closet-gift-meter')).toBeTruthy();

    cleanup();
    const at25 = grantDecor({ ...emptyProgress(), stars: 1000 }, '1-2', DECOR_CATALOG, now).progress;
    expect(nextStarGift(at25, '1-2', DECOR_CATALOG)).toBeNull();
    render(<NextGiftLine gift={null} stars={1000} band="1-2" />);
    expect(screen.getByTestId('closet-gift').getAttribute('data-done')).toBe('true');
    expect(screen.getByTestId('closet-gift').textContent).toBe('모두 모았어요!');
  });
});
