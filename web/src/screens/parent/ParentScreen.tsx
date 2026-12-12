import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { IconButton } from '../../components/IconButton';
import { useRoute } from '../../hooks/useRoute';
import { gradeLabel, type Grade } from '../../lib/grade';
import { advanceFlow, startBandFlow, startFlow, type Flow, type FlowEvent } from '../../lib/parentFlow';
import type { PinRecord } from '../../lib/parentPin';
import { bandOfGrade, type AgeBand } from '../../lib/ageBand';
import { bandName, type BandChoice } from '../../lib/bandChoice';
import { changeGrade, changeNickname, NICKNAME_CHANGE_TEXT } from '../../lib/profile';
import { isSelfSettings, settingsTitle } from '../../lib/selfSettings';
import { buildWeeklyReport } from '../../lib/report/weekly';
import { HOME_ROUTE } from '../../lib/route';
import { useSound } from '../../sound/soundContext';
import { useAppStore, usePackSource } from '../dataContext';
import { useProfile } from '../profileContext';
import { ParentInfo } from './ParentInfo';
import { ParentGateSheet } from './ParentGateSheet';
import { PassCard } from './PassCard';
import { PasswordChangeSheet } from './PasswordChangeSheet';
import { PinConfirmSheet } from './PinConfirmSheet';
import { SettingsCard } from './SettingsCard';
import { WeeklySummary } from './WeeklySummary';
import { ParentGateProvider } from './parentGateContext';
import { useParentGate } from './parentGateState';
import { useReportWords } from './useReportWords';
import './ParentScreen.css';

/** /parent (부모 코너, ADR 0015 5절). The one guard sits here: without an open gate only the sheet is rendered. */
function ParentGuard() {
  const { open } = useParentGate();
  const { navigate } = useRoute();
  const { profile } = useProfile();
  // Adult profiles run their own settings: no password, no gate (the others keep it).
  if (profile && isSelfSettings(profile.ageBand)) return <ParentContent />;
  if (!open) {
    return (
      <ParentGateSheet
        onClose={() => {
          navigate(HOME_ROUTE, { replace: true });
        }}
      />
    );
  }
  return <ParentContent />;
}

const TOAST_MS = 2600;

/** The question shown for the current step (one dialog, so two never overlap while one slides out and the next in). */
function askFor(flow: Flow | null): { title: string; note: string; leave: string } | null {
  if (flow?.kind === 'grade' && flow.stage === 'ask' && flow.grade !== undefined) {
    return {
      title: `${gradeLabel(flow.grade)}으로 바꿀까요?`,
      note: '쌓은 별과 기록은 그대로예요. 앞으로 나올 문제만 바뀌어요.',
      leave: '바꾸기',
    };
  }
  if (flow?.kind === 'band' && flow.stage === 'ask' && flow.band !== undefined) {
    return {
      title: `${bandName(flow.band)} 나이대로 바꿀까요?`,
      note: '쌓은 별과 기록은 그대로예요. 홈 화면과 앞으로 나올 문제가 바뀌어요.',
      leave: '바꾸기',
    };
  }
  if (flow?.kind === 'clear' && flow.stage === 'ask') {
    return { title: '학습 기록을 지울까요?', note: '별, 스티커, 꾸미기 아이템, 단어 기록이 모두 지워져요.', leave: '계속' };
  }
  if (flow?.kind === 'clear' && flow.stage === 'ask2') {
    return { title: '정말 지울까요?', note: '지운 기록은 되돌릴 수 없어요.', leave: '지우기' };
  }
  return null;
}
const REASON = {
  grade: '학년을 바꾸려면',
  band: '나이대를 바꾸려면',
  password: '비밀번호를 바꾸려면',
  clear: '기록을 지우려면',
} as const;

/** The parent corner body (시안 1안, one scrolling page). Important changes go through lib/parentFlow: password first, always. */
function ParentContent() {
  const { navigate } = useRoute();
  const { profile, persistProfile, enterProfile, changeBand } = useProfile();
  const store = useAppStore();
  const packs = usePackSource();
  const { muted, setMuted } = useSound();
  const [flow, setFlow] = useState<Flow | null>(null);
  const { resetCancelled } = useParentGate();
  // The gate cancelled a waiting reset when the old password was entered (명세 3-4 3번): say so once.
  const [toast, setToast] = useState<string | null>(resetCancelled ? '비밀번호 재설정 요청을 취소했어요' : null);
  /** Bumped after the record changed, so the report is read again. */
  const [, setVersion] = useState(0);
  const [today] = useState(() => new Date());

  useEffect(() => {
    if (toast === null) return undefined;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, TOAST_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [toast]);

  const progress = profile ? store.loadProgress(profile.id) : null;
  const report = progress ? buildWeeklyReport(progress, today) : null;
  const chips = useReportWords(packs, report?.newWordIds ?? [], progress?.lastPackId);
  const parent = store.loadParent();
  if (!profile || !report) return null;

  const selfMode = isSelfSettings(profile.ageBand);
  /** Starts a flow; in self mode the password step is skipped (there is no parent to ask). */
  const begin = (next: Flow) => {
    setFlow(selfMode ? advanceFlow(next, 'pin-ok').flow : next);
  };

  const send = (event: FlowEvent) => {
    const out = advanceFlow(flow, event);
    setFlow(out.flow);
    if (out.effect === 'grade' && flow?.grade !== undefined) {
      persistProfile(changeGrade(profile, flow.grade));
      enterProfile(changeGrade(profile, flow.grade));
      setToast('바꿨어요');
    } else if (out.effect === 'band' && flow?.band !== undefined) {
      // This screen only renders while the parent gate is open (ParentGuard), so the unlock is real here.
      setToast(changeBand(flow.band, true).ok ? '바꿨어요' : '바꾸지 못했어요');
    } else if (out.effect === 'clear') {
      store.clearProgress(profile.id);
      setVersion((n) => n + 1);
      setToast('지웠어요');
    }
  };
  const savePassword = (record: PinRecord) => {
    store.saveParent({ pin: record }); // a new password drops the old reset request and lock
    setFlow(null);
    setVersion((n) => n + 1);
    setToast('비밀번호를 바꿨어요');
  };

  const pickGrade = (grade: Grade) => {
    if (grade !== profile.grade) begin(startFlow('grade', grade));
  };

  /** Same check as first-run setup; only the nickname is written (v3 `nickname`, no new key). */
  const saveNickname = (value: string): string | null => {
    const result = changeNickname(profile, value);
    if (!result.ok) return NICKNAME_CHANGE_TEXT[result.reason];
    persistProfile(result.profile);
    enterProfile(result.profile);
    setToast('별명을 바꿨어요');
    return null;
  };

  const pickBand = (choice: BandChoice) => {
    const next: AgeBand = choice === 'elem' ? bandOfGrade(6) : choice;
    if (next !== profile.ageBand) begin(startBandFlow(next));
  };

  const ask = askFor(flow);

  return (
    <main className="parent" data-testid="parent-screen">
      <header className="parent-bar">
        <IconButton
          icon="back"
          aria-label="나가기, 홈으로"
          data-testid="parent-exit"
          onClick={() => {
            navigate(HOME_ROUTE);
          }}
        />
        <h1 className="parent-title">{settingsTitle(profile.ageBand)}</h1>
        <span className="parent-bar-end" aria-hidden="true" />
      </header>

      <WeeklySummary report={report} words={chips} />
      <SettingsCard
        nickname={profile.nickname}
        grade={profile.grade}
        ageBand={profile.ageBand}
        onPickGrade={pickGrade}
        onPickBand={pickBand}
        onSaveNickname={saveNickname}
        selfMode={selfMode}
        muted={muted}
        onToggleSound={() => {
          setMuted(!muted);
        }}
        passwordSetOn={parent.pin?.setOn ?? null}
        onChangePassword={() => {
          begin(startFlow('password'));
        }}
        onClearRecords={() => {
          begin(startFlow('clear'));
        }}
      />
      <PassCard />
      <ParentInfo />

      {flow?.stage === 'pin' ? (
        <PinConfirmSheet
          reason={REASON[flow.kind]}
          onConfirmed={() => {
            send('pin-ok');
          }}
          onCancel={() => {
            send('cancel');
          }}
        />
      ) : null}
      {flow?.kind === 'password' && flow.stage === 'setup' ? (
        <PasswordChangeSheet
          onDone={(record) => {
            send('setup-done');
            savePassword(record);
          }}
          onCancel={() => {
            send('cancel');
          }}
        />
      ) : null}
      <ConfirmDialog
        open={ask !== null}
        title={ask?.title ?? ''}
        note={ask?.note ?? null}
        stayLabel="그만두기"
        leaveLabel={ask?.leave ?? ''}
        onStay={() => {
          send('cancel');
        }}
        onLeave={() => {
          send('yes');
        }}
      />
      {toast !== null ? (
        <p className="parent-toast" role="status" data-testid="parent-toast">
          {toast}
        </p>
      ) : (
        <span className="sr-only" role="status" />
      )}
    </main>
  );
}

export default function ParentScreen() {
  return (
    <ParentGateProvider>
      <ParentGuard />
    </ParentGateProvider>
  );
}
