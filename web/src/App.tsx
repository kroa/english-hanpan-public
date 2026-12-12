import { MotionConfig } from 'framer-motion';
import { useState } from 'react';
import { createBundledPackSource } from './data/source';
import { createBundledTalkSource } from './data/talkSource';
import { AppRouter } from './screens/AppRouter';
import { PackSourceContext, StoreContext, TalkSourceContext } from './screens/dataContext';
import { ProfileProvider } from './screens/ProfileProvider';
import { SoundProvider } from './sound/SoundProvider';
import { SpeechProvider } from './sound/SpeechProvider';
import { createBrowserAppStore } from './storage';

export function App() {
  const [store] = useState(createBrowserAppStore);
  const [packs] = useState(createBundledPackSource);
  const [talks] = useState(createBundledTalkSource);
  return (
    <SoundProvider>
      <SpeechProvider>
        <MotionConfig reducedMotion="user">
          <StoreContext.Provider value={store}>
            <PackSourceContext.Provider value={packs}>
              <TalkSourceContext.Provider value={talks}>
                <ProfileProvider store={store}>
                  <AppRouter />
                </ProfileProvider>
              </TalkSourceContext.Provider>
            </PackSourceContext.Provider>
          </StoreContext.Provider>
        </MotionConfig>
      </SpeechProvider>
    </SoundProvider>
  );
}
