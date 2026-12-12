import { APP_VERSION } from '../../config/app';
import './ParentCards.css';

/** Documents that do not exist yet say "준비 중" (명세 4절 5번); they become links when the pages are published. */
const ROWS = ['개인정보 처리방침', '이용 안내', '문의하기'] as const;

export function ParentInfo() {
  return (
    <section className="pcard" aria-labelledby="pinfo-title" data-testid="parent-info">
      <h2 id="pinfo-title" className="pcard-title">
        안내
      </h2>
      <ul className="pinfo">
        {ROWS.map((label) => (
          <li key={label} className="pinfo-row" data-testid="info-row">
            <span>{label}</span>
            <span className="pcard-tag">준비 중</span>
          </li>
        ))}
      </ul>
      <p className="pinfo-version" data-testid="app-version">
        영어한판 v{APP_VERSION}
      </p>
    </section>
  );
}
