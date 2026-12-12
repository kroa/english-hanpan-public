// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBundledPackSource } from '../data/source';
import { createBundledTalkSource } from '../data/talkSource';
import type { Speaker } from '../lib/speech';
import { SpeechProvider } from '../sound/SpeechProvider';
import { createAppStore, type AppStore } from '../storage';
import { PROFILE_KEY, serializeProfile } from '../storage/schema';
import { renderWithSound } from '../test/sound';
import { AppRouter } from './AppRouter';
import { PackSourceContext, StoreContext, TalkSourceContext } from './dataContext';
import { ProfileProvider } from './ProfileProvider';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

const silentSpeaker: Speaker = { supported: true, speak: () => Promise.resolve('spoken'), cancel: () => undefined, warmUp: () => undefined };

function renderApp(store: AppStore, path = '/') {
  window.history.replaceState(null, '', path);
  return renderWithSound(
    <SpeechProvider speaker={silentSpeaker}>
      <StoreContext.Provider value={store}>
        <PackSourceContext.Provider value={createBundledPackSource()}>
          <TalkSourceContext.Provider value={createBundledTalkSource()}>
            <ProfileProvider store={store}>
              <AppRouter />
            </ProfileProvider>
          </TalkSourceContext.Provider>
        </PackSourceContext.Provider>
      </StoreContext.Provider>
    </SpeechProvider>,
  );
}

const saved = { id: 'p1', nickname: '콩이', grade: 6, ageBand: 'elem-6', createdAt: '2026-11-22T00:00:00.000Z' } as const;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
  // jsdom has no matchMedia; framer-motion asks it for prefers-reduced-motion.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete document.documentElement.dataset.grade;
  window.history.replaceState(null, '', '/');
});

const nickname = () => screen.getByLabelText('별명');
const start = () => screen.getByRole('button', { name: '시작하기!' });

/** The parent password step that ends setup (명세 3-2): the same 4 digits twice, then waits until the hash is saved. */
async function finishPin(): Promise<void> {
  for (let round = 0; round < 2; round += 1) {
    for (const digit of '4826') {
      fireEvent.click(within(screen.getByRole('group', { name: '숫자 키패드' })).getByRole('button', { name: digit }));
    }
    fireEvent.click(screen.getByTestId('pin-setup-next'));
  }
  await vi.waitFor(() => {
    expect(screen.queryByTestId('pin-setup')).toBeNull();
  }, { timeout: 5000 });
}

describe('first-run setup', () => {
  it('shows setup with only a nickname field and a grade radio group (A1, A2)', () => {
    const { container } = renderApp(createAppStore(memoryStorage()));
    expect(screen.getByTestId('setup-screen')).toBeTruthy();
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(1);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['1학년', '2학년', '3학년', '4학년', '5학년', '6학년']);
    expect(screen.getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(0); // nothing chosen at first (H2)
    expect(document.documentElement.dataset.grade).toBe('3-4');
    expect(start().getAttribute('aria-disabled')).toBe('true');
  });

  it('explains what is missing instead of starting (A3: 0 characters, no grade)', () => {
    const storage = memoryStorage();
    renderApp(createAppStore(storage));
    fireEvent.click(start());
    expect(screen.getByText('별명을 적어 줘!')).toBeTruthy();
    expect(screen.getByText('몇 학년인지 골라 줘!')).toBeTruthy();
    fireEvent.change(nickname(), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('radio', { name: '4학년' }));
    fireEvent.click(start());
    expect(screen.getByText('별명을 적어 줘!')).toBeTruthy();
    expect(storage.data.size).toBe(0);
  });

  it('blocks 9 characters and allows 8 (A3)', () => {
    renderApp(createAppStore(memoryStorage()));
    fireEvent.click(screen.getByRole('radio', { name: '1학년' }));
    fireEvent.change(nickname(), { target: { value: '가나다라마바사아자' } });
    expect(screen.getByText('별명은 8글자까지야')).toBeTruthy();
    expect(start().getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(nickname(), { target: { value: '가나다라마바사아' } });
    expect(screen.queryByText('별명은 8글자까지야')).toBeNull();
    expect(start().getAttribute('aria-disabled')).toBe('false');
  });

  it('previews the mood group as soon as a grade is picked; arrow keys move the choice through all six', () => {
    renderApp(createAppStore(memoryStorage()));
    const first = screen.getByRole('radio', { name: '1학년' });
    fireEvent.click(first);
    expect(first.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.grade).toBe('1-2');
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: '2학년' }).getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.grade).toBe('1-2'); // same group: no change
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: '3학년' }).getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.grade).toBe('3-4');
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(document.documentElement.dataset.grade).toBe('1-2');
  });

  it.each([1, 2, 3, 4, 5, 6])('saves grade %i exactly as picked (H2 boundaries 1 and 6)', async (grade) => {
    const storage = memoryStorage();
    renderApp(createAppStore(storage));
    fireEvent.change(nickname(), { target: { value: '콩' } });
    fireEvent.click(screen.getByRole('radio', { name: `${String(grade)}학년` }));
    fireEvent.click(start());
    await finishPin();
    const stored = JSON.parse(storage.data.get(PROFILE_KEY) ?? '{}') as { profile: { ageBand: string; grade?: number } };
    expect(stored.profile.ageBand).toBe(`elem-${String(grade)}`);
    expect(stored.profile.grade).toBeUndefined();
  });

  it('saves a 1-character trimmed nickname, welcomes, then lands on /home', async () => {
    const storage = memoryStorage();
    renderApp(createAppStore(storage));
    fireEvent.change(nickname(), { target: { value: ' 콩 ' } });
    fireEvent.click(screen.getByRole('radio', { name: '6학년' }));
    fireEvent.click(start());
    await finishPin();
    expect(screen.getByText('콩, 반가워!')).toBeTruthy();
    const stored = JSON.parse(storage.data.get(PROFILE_KEY) ?? '{}') as { v: number; profile: { nickname: string; ageBand: string; grade?: number; confirmGrade?: true } };
    expect(stored.v).toBe(3);
    expect(stored.profile.ageBand).toBe('elem-6');
    expect(stored.profile.grade).toBeUndefined();
    expect(stored.profile.confirmGrade).toBeUndefined();
    expect(stored.profile.nickname).toBe('콩');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(window.location.pathname).toBe('/home');
    expect(await screen.findByTestId('home-screen')).toBeTruthy();
    expect(document.documentElement.dataset.grade).toBe('5-6');
  });

  it('still works when the device cannot store anything', async () => {
    renderApp(createAppStore(null));
    fireEvent.change(nickname(), { target: { value: '별' } });
    fireEvent.click(screen.getByRole('radio', { name: '4학년' }));
    fireEvent.click(start());
    await finishPin();
    fireEvent.click(screen.getByRole('button', { name: '홈으로 바로 가기' }));
    expect(await screen.findByTestId('home-screen')).toBeTruthy();
  });
});

describe('routing guards', () => {
  const store = () => createAppStore(memoryStorage({ [PROFILE_KEY]: serializeProfile(saved) }));

  it('goes straight home when a profile is saved (A4)', async () => {
    renderApp(store(), '/');
    expect(await screen.findByTestId('home-screen')).toBeTruthy();
    expect(window.location.pathname).toBe('/home');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('콩이');
    expect(screen.getByTestId('plays-left').textContent).toBe('오늘 3판 남았어요');
    expect(document.documentElement.dataset.grade).toBe('5-6');
  });

  it('acceptance 9: /parent keeps its URL and draws only the gate sheet, never the content', async () => {
    renderApp(store(), '/parent');
    expect(await screen.findByTestId('parent-gate')).toBeTruthy();
    expect(window.location.pathname).toBe('/parent');
    expect(screen.queryByTestId('parent-screen')).toBeNull();
    expect(screen.queryByTestId('parent-summary')).toBeNull();
  });

  it('device storage unusable: /parent still asks for a password, opens, and shows the empty week (보안 후속 3)', async () => {
    const memoryOnly = createAppStore(null);
    memoryOnly.saveProfile(saved);
    renderApp(memoryOnly, '/parent');
    expect((await screen.findByTestId('parent-gate')).getAttribute('data-mode')).toBe('create');
    await finishPin();
    expect(await screen.findByTestId('parent-screen')).toBeTruthy();
    expect(screen.getByTestId('sum-note').textContent).toBe('이번 주 첫 놀이를 기다리고 있어요');
    expect(screen.getByTestId('attend-label').textContent).toBe('이번 주 출석 0/7일');
    expect(screen.getByTestId('pass-hint').textContent).toBe('준비 중이에요');
    expect(memoryOnly.loadParent().pin).toBeDefined(); // kept in memory for this session
  });

  it('/parent without a profile goes to / (the gate is not the only guard)', () => {
    renderApp(createAppStore(memoryStorage()), '/parent');
    expect(window.location.pathname).toBe('/');
  });

  it('sends home and play to / without a profile', () => {
    renderApp(createAppStore(memoryStorage()), '/play/listen/g1-animals');
    expect(window.location.pathname).toBe('/');
    expect(screen.getByTestId('setup-screen')).toBeTruthy();
  });

  it('opens the game for an open pack, sends a locked pack home, and replaces unknown paths', async () => {
    renderApp(store(), '/play/listen/g1-animals');
    expect(await screen.findByTestId('home-screen')).toBeTruthy();
    expect(window.location.pathname).toBe('/home');
    cleanup();
    renderApp(store(), '/play/listen/g6-nature');
    const play = await screen.findByTestId('play-screen');
    expect(play.dataset.pack).toBe('g6-nature');
    expect(await screen.findByTestId('start-round')).toBeTruthy();
    act(() => {
      window.history.pushState(null, '', '/nope');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(window.location.pathname).toBe('/home');
  });
});

describe('sound wake-up and /check-sound', () => {
  const store = () => createAppStore(memoryStorage({ [PROFILE_KEY]: serializeProfile(saved) }));

  it('"오늘의 한 판" wakes Web Audio inside the tap', async () => {
    const { unlock } = renderApp(store(), '/home');
    fireEvent.click(await screen.findByTestId('today-button'));
    expect(unlock).toHaveBeenCalledTimes(1);
  });

  it('/check-sound opens without a profile and shows no child data', async () => {
    renderApp(createAppStore(memoryStorage()), '/check-sound');
    expect(await screen.findByTestId('sound-check')).toBeTruthy();
    expect(window.location.pathname).toBe('/check-sound');
    // jsdom has no speechSynthesis
    expect(screen.getByTestId('check-supported').textContent).toBe('없음');
  });

  it('/check-sound with a profile never shows the nickname', async () => {
    renderApp(store(), '/check-sound');
    expect(await screen.findByTestId('sound-check')).toBeTruthy();
    expect(document.body.textContent).not.toContain(saved.nickname);
  });
});
