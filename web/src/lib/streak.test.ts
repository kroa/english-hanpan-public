import { describe, expect, it } from 'vitest';
import type { Attendance } from './learning';
import {
  resultStreak,
  streakChipLabel,
  streakChipText,
  streakHomeText,
  streakSentence,
  streakView,
  type CellState,
} from './streak';

/** 2026-11-25 (Wednesday) 12:00 KST. 11-23 is the Monday of that week. */
const WED = new Date('2026-11-25T03:00:00Z');
const att = (lastDay: string | null, streak: number, best = streak): Attendance => ({ lastDay, streak, best });
const cells = (a: Attendance, now = WED): CellState[] => [...streakView(a, now).cells];

describe('streakView: this week (Monday start, KST)', () => {
  it('never attended: only today is marked, as "today"', () => {
    const v = streakView(att(null, 0), WED);
    expect(v.streak).toBe(0);
    expect(v.attended).toBe(false);
    expect(v.todayIndex).toBe(2);
    expect(v.cells).toEqual(['empty', 'empty', 'today', 'empty', 'empty', 'empty', 'empty']);
  });

  it('attended only today: one done cell, today-done', () => {
    expect(cells(att('2026-11-25', 1))).toEqual(['empty', 'empty', 'today-done', 'empty', 'empty', 'empty', 'empty']);
  });

  it('through yesterday, today still open: the run is kept and today waits', () => {
    const v = streakView(att('2026-11-24', 2), WED);
    expect(v.streak).toBe(2);
    expect(v.cells).toEqual(['done', 'done', 'today', 'empty', 'empty', 'empty', 'empty']);
  });

  it('a run longer than this week fills only the days of this week, the number stays', () => {
    const v = streakView(att('2026-11-25', 7), WED);
    expect(v.streak).toBe(7);
    expect(v.cells).toEqual(['done', 'done', 'today-done', 'empty', 'empty', 'empty', 'empty']);
  });

  it('last attended the day before yesterday: streak shows 0 and no cell is filled', () => {
    const v = streakView(att('2026-11-23', 5, 5), WED);
    expect(v.streak).toBe(0);
    expect(v.best).toBe(5);
    expect(v.cells).toEqual(['empty', 'empty', 'today', 'empty', 'empty', 'empty', 'empty']);
  });

  it('Monday: the week starts today (index 0); Sunday: today is the last cell', () => {
    const mon = new Date('2026-11-23T03:00:00Z');
    expect(streakView(att('2026-11-22', 3), mon).cells).toEqual(['today', 'empty', 'empty', 'empty', 'empty', 'empty', 'empty']);
    const sun = new Date('2026-11-29T03:00:00Z');
    expect(streakView(att('2026-11-29', 7), sun).cells).toEqual(['done', 'done', 'done', 'done', 'done', 'done', 'today-done']);
  });

  it('week boundary is KST midnight: 23:59 KST Sunday is still Sunday, 00:00 Monday is index 0', () => {
    expect(streakView(att(null, 0), new Date('2026-11-29T14:59:59Z')).todayIndex).toBe(6);
    expect(streakView(att(null, 0), new Date('2026-11-29T15:00:00Z')).todayIndex).toBe(0);
  });

  it('always exactly seven cells and exactly one today', () => {
    for (const a of [att(null, 0), att('2026-11-25', 1), att('2026-11-24', 30, 30), att('2026-11-01', 4, 9)]) {
      const v = streakView(a, WED);
      expect(v.cells).toHaveLength(7);
      expect(v.cells.filter((c) => c === 'today' || c === 'today-done')).toHaveLength(1);
    }
  });

  it('best is never below the shown streak', () => {
    expect(streakView(att('2026-11-25', 4, 2), WED).best).toBe(4);
  });
});

describe('streakSentence and home text', () => {
  it('reads one sentence per state', () => {
    expect(streakSentence(streakView(att(null, 0, 0), WED))).toBe('오늘 시작해요');
    expect(streakSentence(streakView(att('2026-11-20', 3, 5), WED))).toBe('오늘 시작해요, 최고 기록 5일');
    expect(streakSentence(streakView(att('2026-11-25', 7), WED))).toBe('연속 7일, 오늘 완료');
    expect(streakSentence(streakView(att('2026-11-24', 3), WED))).toBe('연속 3일, 오늘 한 판 하면 이어져요');
  });

  it('1~2학년 has no words; 0 is never shown as "0일"', () => {
    expect(streakHomeText('1-2', streakView(att('2026-11-25', 3), WED))).toEqual({ title: null, bestText: null, status: null });
    for (const band of ['3-4', '5-6'] as const) {
      const text = streakHomeText(band, streakView(att(null, 0, 0), WED));
      expect(text.title).toBe(band === '3-4' ? '새로 시작해요' : '오늘 시작해요');
      expect(JSON.stringify(text)).not.toMatch(/0일/);
    }
  });

  it('3~4학년: "연속 N일", best on the right, status line', () => {
    const t = streakHomeText('3-4', streakView(att('2026-11-25', 3, 5), WED));
    expect(t).toEqual({ title: '연속 3일', bestText: '최고 5일', status: '오늘 완료!' });
    expect(streakHomeText('3-4', streakView(att('2026-11-24', 3, 5), WED)).status).toBe('오늘 한 판 하면 이어져요');
  });

  it('5~6학년: one plain line "연속 N일 · 최고 M일", no exclamation', () => {
    const t = streakHomeText('5-6', streakView(att('2026-11-25', 3, 5), WED));
    expect(t.title).toBe('연속 3일 · 최고 5일');
    expect(t.status).toBeNull();
    expect(streakHomeText('5-6', streakView(att('2026-11-20', 3, 5), WED)).title).toBe('오늘 시작해요 · 최고 5일');
  });
});

describe('resultStreak: what the finished round changed', () => {
  it('first ever round: kind first, streak 1, no new-best tag', () => {
    expect(resultStreak(att(null, 0, 0), att('2026-11-25', 1, 1))).toEqual({ kind: 'first', streak: 1, from: 1, newBest: false });
  });

  it('next day: continue, counts from the old number; tag only from 3 days and above the old best', () => {
    expect(resultStreak(att('2026-11-24', 1, 1), att('2026-11-25', 2, 2))).toEqual({ kind: 'continue', streak: 2, from: 1, newBest: false });
    expect(resultStreak(att('2026-11-24', 2, 2), att('2026-11-25', 3, 3))).toEqual({ kind: 'continue', streak: 3, from: 2, newBest: true });
    expect(resultStreak(att('2026-11-24', 3, 5), att('2026-11-25', 4, 5))?.newBest).toBe(false);
    expect(resultStreak(att('2026-11-24', 5, 5), att('2026-11-25', 6, 6))?.newBest).toBe(true);
    expect(resultStreak(att('2026-11-24', 3, 5), att('2026-11-25', 4, 5))?.newBest).toBe(false);
  });

  it('equal to the old best is not a new best', () => {
    expect(resultStreak(att('2026-11-24', 4, 5), att('2026-11-25', 5, 5))?.newBest).toBe(false);
  });

  it('after a gap: restart when the old best was 2 or more, otherwise a plain start; best is never a new-best tag', () => {
    expect(resultStreak(att('2026-11-20', 5, 5), att('2026-11-25', 1, 5))).toEqual({ kind: 'restart', streak: 1, from: 1, newBest: false });
    expect(resultStreak(att('2026-11-20', 1, 1), att('2026-11-25', 1, 1))?.kind).toBe('start');
  });

  it('nothing to show when today was already counted or the clock went back', () => {
    const a = att('2026-11-25', 2, 2);
    expect(resultStreak(a, a)).toBeNull();
    expect(resultStreak(att('2026-11-26', 4, 4), att('2026-11-26', 4, 4))).toBeNull();
  });
});

describe('chip wording by grade band', () => {
  it('1~2학년 shows the number only (no text); label is read for screen readers', () => {
    expect(streakChipText('1-2', 'continue', 3)).toBeNull();
    expect(streakChipLabel({ kind: 'continue', streak: 3, from: 2, newBest: false })).toBe('연속 3일째');
    expect(streakChipLabel({ kind: 'continue', streak: 3, from: 2, newBest: true })).toBe('연속 3일째, 새 최고 기록');
  });

  it('3~4학년 vs 5~6학년', () => {
    expect(streakChipText('3-4', 'continue', 3)).toBe('연속 3일째!');
    expect(streakChipText('5-6', 'continue', 3)).toBe('연속 3일');
    expect(streakChipText('3-4', 'first', 1)).toBe('첫 출석!');
    expect(streakChipText('5-6', 'first', 1)).toBe('연속 1일');
    expect(streakChipText('3-4', 'restart', 1)).toBe('다시 시작! 연속 1일');
    expect(streakChipText('5-6', 'restart', 1)).not.toContain('!');
  });
});
