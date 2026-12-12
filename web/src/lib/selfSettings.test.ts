import { describe, expect, it } from 'vitest';
import { AGE_BANDS } from './ageBand';
import { isSelfSettings, settingsEntryLabel, settingsTitle } from './selfSettings';

describe('self settings', () => {
  it('only adult skips the parent check; every other band keeps it', () => {
    for (const band of AGE_BANDS) expect(isSelfSettings(band)).toBe(band === 'adult');
  });
  it('words the screen as 내 설정 for adult only', () => {
    expect(settingsTitle('adult')).toBe('내 설정');
    expect(settingsEntryLabel('adult')).toBe('내 설정');
    for (const band of ['elem-1', 'elem-6', 'middle', 'high'] as const) {
      expect(settingsTitle(band)).toBe('부모님 코너');
      expect(settingsEntryLabel(band)).toBe('부모님');
    }
  });
});
