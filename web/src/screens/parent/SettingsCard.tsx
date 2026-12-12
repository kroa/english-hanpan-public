import { useId, useState } from "react";
import { Button } from "../../components/Button";
import { isElementary, type AgeBand } from "../../lib/ageBand";
import { bandName, choiceOfBand, type BandChoice } from "../../lib/bandChoice";
import { gradeLabel, type Grade } from "../../lib/grade";
import { dotDate } from "../../lib/parentPin";
import { BandPicker } from "../setup/BandPicker";
import { GradePicker } from "../setup/GradePicker";
import "./ParentCards.css";

interface SettingsCardProps {
  nickname: string;
  grade: Grade;
  ageBand: AgeBand;
  onPickBand: (choice: BandChoice) => void;
  onPickGrade: (grade: Grade) => void;
  /** Saves a new nickname; returns the reason text when it is refused, null when saved. */
  onSaveNickname: (value: string) => string | null;
  /** Adult profiles run this screen themselves: no band picker, no password section. */
  selfMode: boolean;
  muted: boolean;
  onToggleSound: () => void;
  /** KST day the password was set, or null when unknown. */
  passwordSetOn: string | null;
  onChangePassword: () => void;
  onClearRecords: () => void;
}

/** 설정 (명세 4절 3번·6번): child profile (nickname and grade only), grade, sound, password, erase. Every change here is re-confirmed by the caller. */
export function SettingsCard({
  nickname,
  grade,
  ageBand,
  onPickBand,
  onPickGrade,
  onSaveNickname,
  selfMode,
  muted,
  onToggleSound,
  passwordSetOn,
  onChangePassword,
  onClearRecords,
}: SettingsCardProps) {
  const nickId = useId();
  const [draft, setDraft] = useState(nickname);
  const [nickError, setNickError] = useState<string | null>(null);
  const saveNick = () => {
    setNickError(onSaveNickname(draft));
  };
  return (
    <section
      className="pcard"
      aria-labelledby="pset-title"
      data-testid="parent-settings"
    >
      <header className="pcard-head">
        <h2 id="pset-title" className="pcard-title">
          설정
        </h2>
        <span className="pcard-sub" data-testid="child-info">
          {nickname} ·{" "}
          {isElementary(ageBand) ? gradeLabel(grade) : bandName(ageBand)}
        </span>
      </header>

      <form
        className="pset-block"
        data-testid="nickname-settings"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          saveNick();
        }}
      >
        <label htmlFor={nickId} className="pset-label">
          별명 바꾸기
        </label>
        <div className="pset-nick">
          <input
            id={nickId}
            className="pset-nick-input"
            type="text"
            name="nickname"
            value={draft}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby={`${nickId}-hint`}
            aria-invalid={nickError !== null}
            onChange={(e) => {
              setDraft(e.target.value);
              setNickError(null);
            }}
          />
          <Button
            variant="secondary"
            data-testid="nickname-save"
            onClick={saveNick}
          >
            저장
          </Button>
        </div>
        <p id={`${nickId}-hint`} className="pcard-note-inline">
          실명은 쓰지 마세요. 별명만 저장돼요
        </p>
        <p
          className="pset-nick-error"
          role="alert"
          data-testid="nickname-error"
        >
          {nickError}
        </p>
      </form>

      {selfMode ? null : (
        <div className="pset-block" data-testid="band-settings">
          <p id="pset-band" className="pset-label">
            나이대 바꾸기
          </p>
          <BandPicker
            value={choiceOfBand(ageBand)}
            labelledBy="pset-band"
            onChange={onPickBand}
          />
          <p className="pcard-note-inline">
            바꾸려면 비밀번호가 필요해요. 쌓은 별과 기록은 그대로예요.
          </p>
        </div>
      )}

      {isElementary(ageBand) ? (
        <div className="pset-block">
          <p id="pset-grade" className="pset-label">
            학년 바꾸기
          </p>
          <GradePicker
            value={grade}
            current={grade}
            labelledBy="pset-grade"
            onChange={onPickGrade}
          />
          <p className="pcard-note-inline">
            바꿔도 쌓은 별과 기록은 그대로예요. 앞으로 나올 문제만 바뀌어요.
          </p>
        </div>
      ) : null}

      <div className="pset-row">
        <span className="pset-label" id="pset-sound">
          효과음·발음 소리
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={!muted}
          aria-labelledby="pset-sound"
          className="pswitch"
          data-testid="sound-switch"
          onClick={onToggleSound}
        >
          <span className="pswitch-knob" aria-hidden="true" />
          <span className="sr-only">{muted ? "꺼짐" : "켜짐"}</span>
        </button>
      </div>

      {selfMode ? null : (
        <div className="pset-block">
          <p className="pset-label" data-testid="password-set-on">
            비밀번호 설정일:{" "}
            {passwordSetOn === null ? "알 수 없어요" : dotDate(passwordSetOn)}
          </p>
          <Button
            variant="secondary"
            data-testid="change-password"
            onClick={onChangePassword}
          >
            비밀번호 바꾸기
          </Button>
        </div>
      )}

      <div className="pset-block pset-danger">
        <p className="pset-label">학습 기록 지우기</p>
        <p className="pcard-note-inline">
          별, 스티커, 꾸미기 아이템과 단어 기록이 모두 지워져요. 닉네임과 학년은
          그대로예요.
        </p>
        <Button
          variant="blush"
          data-testid="clear-records"
          onClick={onClearRecords}
        >
          기록 지우기
        </Button>
      </div>
    </section>
  );
}
