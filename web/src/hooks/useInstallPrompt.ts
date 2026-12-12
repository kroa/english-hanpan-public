import { useCallback, useEffect, useState } from 'react';
import { INSTALL_DISMISSED_KEY, installMode, isIosSafari, type InstallMode } from '../lib/install';
import { browserStorage } from '../lib/mute';

/** The non-standard event Chromium fires when the page is installable. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function readDismissedAt(): number | null {
  try {
    const raw = browserStorage()?.getItem(INSTALL_DISMISSED_KEY);
    const n = raw === null || raw === undefined ? NaN : Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

export interface InstallState {
  mode: InstallMode;
  /** Chromium: show the browser's install dialog. iOS mode: the caller opens its own sheet instead. */
  install: () => Promise<void>;
}

/** Holds the deferred install prompt and decides what the home button does (install-button.md 4절). */
export function useInstallPrompt(): InstallState {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [dismissedAt, setDismissedAt] = useState<number | null>(readDismissedAt);
  const [now] = useState(() => Date.now()); // page-load time; the 7-day rule needs no ticking clock

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setEvent(null);
      setInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const mode = installed
    ? 'hidden'
    : installMode({
        hasPrompt: event !== null,
        standalone: isStandalone(),
        iosSafari: isIosSafari(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
        dismissedAt,
        now,
      });

  const install = useCallback(async () => {
    if (!event) return;
    setEvent(null); // the saved event works once; hide the button whatever the answer is
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'dismissed') {
        const now = Date.now();
        setDismissedAt(now);
        try {
          browserStorage()?.setItem(INSTALL_DISMISSED_KEY, String(now));
        } catch {
          /* private mode: the button stays hidden for this visit only */
        }
      }
    } catch {
      /* the browser refused to show the dialog; nothing to tell a child */
    }
  }, [event]);

  return { mode, install };
}
