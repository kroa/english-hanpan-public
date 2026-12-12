// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LetterKeyboard } from './LetterKeyboard';

afterEach(cleanup);

const rows = () => screen.getAllByTestId('letter-keyboard')[0]?.querySelectorAll('.letter-keyboard-row') ?? [];
const rowText = (i: number) =>
  Array.from(rows()[i]?.querySelectorAll('button') ?? []).map((b) => b.getAttribute('aria-label') ?? b.textContent);

describe('LetterKeyboard (sentence-dictation.md 5절, ADR 0018 PR4)', () => {
  it('word mode is unchanged: abc rows, erase at the end, no space', () => {
    render(<LetterKeyboard onLetter={vi.fn()} onErase={vi.fn()} />);
    expect(rows()).toHaveLength(5);
    expect(rowText(4)).toEqual(['y', 'z', '지우기']);
    expect(screen.queryByTestId('space-key')).toBeNull();
  });

  it('grades 3~5 on a phone: space next to y z, no Shift or marks', () => {
    const onLetter = vi.fn();
    render(<LetterKeyboard onLetter={onLetter} onErase={vi.fn()} space />);
    expect(rowText(4)).toEqual(['y', 'z', '띄어쓰기', '지우기']);
    expect(screen.queryByTestId('shift-key')).toBeNull();
    expect(screen.queryAllByTestId('mark-key')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('space-key'));
    expect(onLetter).toHaveBeenLastCalledWith(' ');
  });

  it("grade 6 on a phone: a row of Shift and ' , . ? !; Shift shows capitals and sends them", () => {
    const onLetter = vi.fn();
    const onShift = vi.fn();
    const { rerender } = render(<LetterKeyboard onLetter={onLetter} onErase={vi.fn()} space marks onShift={onShift} />);
    expect(rows()).toHaveLength(6);
    expect(rowText(5)).toEqual(['대문자', "'", ',', '.', '?', '!']);
    fireEvent.click(screen.getByTestId('shift-key'));
    expect(onShift).toHaveBeenCalledTimes(1);
    rerender(<LetterKeyboard onLetter={onLetter} onErase={vi.fn()} space marks caps onShift={onShift} />);
    expect(screen.getByTestId('shift-key').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'W' }));
    expect(onLetter).toHaveBeenLastCalledWith('W');
    fireEvent.click(screen.getByRole('button', { name: '?' }));
    expect(onLetter).toHaveBeenLastCalledWith('?');
  });

  it('grade 6 qwerty (tablet): Shift before z, marks around a wide space', () => {
    render(<LetterKeyboard onLetter={vi.fn()} onErase={vi.fn()} layout="qwerty" space marks />);
    expect(rowText(2)).toEqual(['대문자', 'z', 'x', 'c', 'v', 'b', 'n', 'm', '지우기']);
    expect(rowText(3)).toEqual(["'", ',', '띄어쓰기', '.', '?', '!']);
  });

  it('grades 3~5 qwerty: a space row only', () => {
    render(<LetterKeyboard onLetter={vi.fn()} onErase={vi.fn()} layout="qwerty" space />);
    expect(rowText(3)).toEqual(['띄어쓰기']);
  });

  it('the pulse marks Shift and the given end mark only', () => {
    render(<LetterKeyboard onLetter={vi.fn()} onErase={vi.fn()} space marks pulse={['shift', '?']} pulseKey={1} />);
    const board = screen.getByTestId('letter-keyboard');
    const pulsing = within(board)
      .getAllByRole('button')
      .filter((b) => b.getAttribute('data-pulse') === 'true')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(pulsing).toEqual(['대문자', '?']);
  });

  it('disabled: no key sends anything', () => {
    const onLetter = vi.fn();
    render(<LetterKeyboard onLetter={onLetter} onErase={vi.fn()} space disabled />);
    fireEvent.click(screen.getByTestId('space-key'));
    expect(onLetter).not.toHaveBeenCalled();
  });
});
