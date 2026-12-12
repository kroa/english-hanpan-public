// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithSound } from '../../test/sound';
import { GradeChip } from './GradeChip';
import { GradeConfirm } from './GradeConfirm';
import { GradeSheet } from './GradeSheet';

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

describe('GradeChip', () => {
  it('is one button named "N학년, 학년 바꾸기" that opens a dialog', () => {
    const onPress = vi.fn();
    renderWithSound(<GradeChip grade={3} onPress={onPress} />);
    const chip = screen.getByRole('button', { name: '3학년, 학년 바꾸기' });
    expect(chip.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('GradeSheet', () => {
  const setup = (grade: 1 | 2 | 3 | 4 | 5 | 6 = 3) => {
    const onChange = vi.fn();
    const onCancel = vi.fn();
    renderWithSound(<GradeSheet open grade={grade} onChange={onChange} onCancel={onCancel} onExitComplete={() => undefined} />);
    return { onChange, onCancel };
  };

  it('lists six grades with the current one selected, and "바꾸기" is off until another is picked (H11)', () => {
    const { onChange } = setup(3);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['1학년', '2학년', '3학년', '4학년', '5학년', '6학년']);
    expect(screen.getByRole('radio', { name: '3학년' }).getAttribute('aria-checked')).toBe('true');
    const change = () => screen.getByRole<HTMLButtonElement>('button', { name: '바꾸기' });
    expect(change().disabled).toBe(true);
    fireEvent.click(change());
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: '5학년' }));
    expect(change().disabled).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: '3학년' }));
    expect(change().disabled).toBe(true); // back to the current grade
  });

  it('"바꾸기" gives the picked grade; "그만두기", Esc and the scrim change nothing', () => {
    const { onChange, onCancel } = setup(2);
    fireEvent.click(screen.getByRole('radio', { name: '5학년' }));
    fireEvent.click(screen.getByRole('button', { name: '바꾸기' }));
    expect(onChange).toHaveBeenCalledWith(5);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '그만두기' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('grade-sheet-scrim'));
    expect(onCancel).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('is a modal dialog named "학년 바꾸기", focus starts on the current grade, the page does not scroll', () => {
    setup(4);
    expect(screen.getByRole('dialog', { name: '학년 바꾸기' }).getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: '4학년' }));
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('uses the polite wording from 5학년 and the casual wording below', () => {
    setup(4);
    expect(screen.getByText('지금은 4학년이야. 어느 학년으로 바꿀까?')).toBeTruthy();
    expect(screen.getByText('별과 기록은 그대로야')).toBeTruthy();
    cleanup();
    setup(5);
    expect(screen.getByText('지금은 5학년입니다. 학년을 바꿀까요?')).toBeTruthy();
    expect(screen.getByText('별과 기록은 그대로예요')).toBeTruthy();
  });
});

describe('GradeConfirm', () => {
  it('asks "N학년이 맞아?" with two answers; the scrim and Esc do not close it (H10)', () => {
    const onYes = vi.fn();
    const onChange = vi.fn();
    renderWithSound(<GradeConfirm open grade={4} onYes={onYes} onChange={onChange} />);
    expect(screen.getByRole('dialog', { name: '4학년이 맞아?' })).toBeTruthy();
    expect(screen.getByText('4학년 단어로 놀 거야. 다르면 바꿀 수 있어!')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('grade-confirm-scrim'));
    expect(onYes).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '맞아요' }));
    expect(onYes).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '바꿀래요' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('5~6학년 get the polite question', () => {
    renderWithSound(<GradeConfirm open grade={6} onYes={() => undefined} onChange={() => undefined} />);
    expect(screen.getByRole('dialog', { name: '6학년이 맞나요?' })).toBeTruthy();
  });

  it('renders nothing while closed', () => {
    renderWithSound(<GradeConfirm open={false} grade={4} onYes={() => undefined} onChange={() => undefined} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
