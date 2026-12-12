// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { InfoCard } from './InfoCard';

afterEach(cleanup);

describe('InfoCard', () => {
  it('shows label, value and note', () => {
    render(
      <InfoCard label="연속 출석" value="5일째">
        최고 기록 <strong>12일</strong>
      </InfoCard>,
    );
    const card = screen.getByTestId('info-card');
    expect(card.className).toBe('info-card');
    expect(screen.getByText('연속 출석').className).toBe('info-card-label');
    expect(screen.getByText('5일째').className).toBe('info-card-value');
    expect(card.querySelector('.info-card-note')?.textContent).toBe('최고 기록 12일');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('renders an accessible navy-toned progress bar when given progress', () => {
    render(<InfoCard label="내 레벨" value="Lv. 3" progress={{ value: 60, label: '다음 레벨까지' }} />);
    const bar = screen.getByRole('progressbar', { name: '다음 레벨까지' });
    expect(bar.getAttribute('aria-valuenow')).toBe('60');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.classList.contains('progress--navy')).toBe(true);
    expect(screen.getByTestId('info-card').querySelector('.info-card-note')).toBeNull();
  });

  it('respects a custom max', () => {
    render(<InfoCard label="별" value="3" progress={{ value: 3, max: 5, label: '별 모음' }} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuemax')).toBe('5');
  });
});
