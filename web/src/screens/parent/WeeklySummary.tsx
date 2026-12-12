import { motion, useReducedMotion } from 'framer-motion';
import { GAME_LABEL, attendanceFraction, changeLabel, percent, weekRangeLabel } from '../../lib/report/format';
import type { WeeklyReport } from '../../lib/report/weekly';
import type { WordChip } from './useReportWords';
import './WeeklySummary.css';

interface WeeklySummaryProps {
  report: WeeklyReport;
  /** Chips of `report.newWordIds`, as far as the packs know them. */
  words: readonly WordChip[];
}

/** 이번 주 학습 요약 (시안 1안): navy card with the attendance bar, new words, per-game accuracy. Props only, no calculation. */
export function WeeklySummary({ report, words }: WeeklySummaryProps) {
  const reduce = useReducedMotion() ?? false;
  const days = report.learnedDays;
  return (
    <>
      <section className="psum" aria-labelledby="psum-title" data-testid="parent-summary" data-empty={report.empty}>
        <header className="psum-head">
          <h2 id="psum-title" className="psum-title">
            이번 주 학습 요약
          </h2>
          <span className="psum-range">{weekRangeLabel(report.weekStart)}</span>
        </header>
        <dl className="psum-numbers">
          <div className="psum-num">
            <dt>학습한 날</dt>
            <dd data-testid="sum-days">{days}일</dd>
          </div>
          <div className="psum-num">
            <dt>연속 출석</dt>
            <dd data-testid="sum-streak">{report.streak}일</dd>
          </div>
          <div className="psum-num">
            <dt>이번 주 별</dt>
            <dd data-testid="sum-stars">{report.stars}개</dd>
          </div>
        </dl>
        <div className="psum-attend">
          <p className="psum-attend-label" data-testid="attend-label">
            이번 주 출석 {days}/7일
          </p>
          <div
            className="psum-bar"
            role="progressbar"
            aria-label="이번 주 출석"
            aria-valuemin={0}
            aria-valuemax={7}
            aria-valuenow={days}
            aria-valuetext={`7일 중 ${String(days)}일`}
            data-testid="attend-bar"
          >
            <motion.span
              className="psum-bar-fill"
              initial={reduce ? false : { scaleX: 0 }}
              animate={{ scaleX: attendanceFraction(days) }}
              transition={{ duration: reduce ? 0.001 : 0.5, ease: [0.34, 1.2, 0.64, 1] }}
            />
          </div>
        </div>
        <p className="psum-note" data-testid="sum-note">
          {report.empty ? '이번 주 첫 놀이를 기다리고 있어요' : `이번 주 받은 스티커 ${String(report.stickers)}개`}
        </p>
      </section>

      <section className="pcard" aria-labelledby="pwords-title" data-testid="parent-words">
        <header className="pcard-head">
          <h2 id="pwords-title" className="pcard-title">
            새로 익힌 단어
          </h2>
          <span className="pcard-tag" data-testid="words-count">
            {report.newWordCount}개
          </span>
        </header>
        {words.length > 0 ? (
          <ul className="pwords">
            {words.map((w) => (
              <li key={w.id} className="pword" data-testid="parent-word">
                <span className="pword-emoji" aria-hidden="true">
                  {w.emoji ?? ''}
                </span>
                <span className="pword-text">
                  <span className="pword-en">{w.word}</span>
                  <span className="pword-ko">{w.meaningKo}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pcard-note">
            {report.newWordCount > 0 ? '단어를 불러오고 있어요' : '새로 익힌 단어는 이번 주 놀이부터 모아 보여 드려요'}
          </p>
        )}
      </section>

      <section className="pcard" aria-labelledby="pgames-title" data-testid="parent-games">
        <header className="pcard-head">
          <h2 id="pgames-title" className="pcard-title">
            게임별 정답률
          </h2>
          <span className="pcard-sub">지난주와 비교</span>
        </header>
        {report.accuracy !== null ? (
          <p className="pcard-compare" data-testid="accuracy-compare">
            전체 {percent(report.accuracy)}
            {report.accuracyChange !== null ? (
              <span className="pcard-delta" data-trend={report.accuracyChange > 0.004 ? 'up' : report.accuracyChange < -0.004 ? 'down' : 'flat'}>
                {changeLabel(report.accuracyChange)}
              </span>
            ) : (
              <span className="pcard-note-inline">다음 주부터 비교해 보여요</span>
            )}
          </p>
        ) : (
          <p className="pcard-note" data-testid="accuracy-compare">
            다음 주부터 비교해 보여요
          </p>
        )}
        {report.games.length > 0 ? (
          <ul className="pgames">
            {report.games.map((g) => (
              <li key={g.game} className="pgame" data-testid="parent-game" data-game={g.game}>
                <span className="pgame-name">
                  {GAME_LABEL[g.game]}
                  <span className="pgame-plays">{g.plays}판</span>
                </span>
                <span className="pgame-acc">{g.accuracy === null ? '-' : percent(g.accuracy)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pcard-note">한 판을 하면 게임별로 보여 드려요</p>
        )}
      </section>
    </>
  );
}
