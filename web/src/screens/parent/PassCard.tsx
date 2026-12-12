import { useId } from 'react';
import { useBilling } from '../../billing';
import { dotDate } from '../../lib/parentPin';
import './ParentCards.css';

/** 이용권 (명세 4절 4번): one status line and a code box that stays off until the server check exists (T21). No prices, no buy button. */
export function PassCard() {
  const status = useBilling().getStatus();
  const hintId = useId();
  const line =
    status.kind === 'trial' ? '무료 체험 중' : status.kind === 'active' ? `이용권 있음 · ${dotDate(status.expiresOn)}까지` : '이용권이 끝났어요';
  return (
    <section className="pcard" aria-labelledby="ppass-title" data-testid="parent-pass">
      <h2 id="ppass-title" className="pcard-title">
        이용권
      </h2>
      <p className="ppass-status" data-testid="pass-status" data-kind={status.kind}>
        {line}
      </p>
      <input
        className="ppass-input"
        type="text"
        disabled
        aria-label="이용권 코드"
        aria-describedby={hintId}
        placeholder="코드 입력"
        data-testid="pass-code"
      />
      <p id={hintId} className="pcard-note-inline" data-testid="pass-hint">
        준비 중이에요
      </p>
    </section>
  );
}
