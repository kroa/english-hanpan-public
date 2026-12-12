import { readFileSync } from 'node:fs';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, waitForSettled } from './game';
import { expectNoSeriousA11yViolations } from './helpers';
import { choiceByText, noMicrophone, talk } from './talk';

/**
 * The new conversation scenes (42 scenes, 7 per grade) played start → every turn → practice → result, on the
 * limits-OFF build (mobile 390x844 and tablet 820x1180 come from the project list). One scene per grade band
 * at least, covering the new scene-strip drawings (night, hospital, library, airport, camping, science, space; hotel, kitchen, winter, street,
 * island) and all 12 scenes of content v3 (one per scene, so every grade 1~6 twice).
 * The reducer-level walk of all 42 scenes and every path is in web/src/data/talk.test.ts.
 */
interface Choice {
  line: { en: string };
  next: string;
}
interface Turn {
  id: string;
  kind: 'single' | 'open';
  answer?: Choice;
  choices?: Choice[];
}
interface SceneFile {
  start: string;
  turns: Turn[];
  practice: { id: string; turnId: string }[];
}
interface CatalogScene {
  id: string;
  grade: number;
  topic: string;
}

const dataDir = new URL('../src/data/talk/', import.meta.url);
const catalog = (JSON.parse(readFileSync(new URL('catalog.json', dataDir), 'utf8')) as { scenes: CatalogScene[] }).scenes;
const loadSceneFile = (id: string): SceneFile => JSON.parse(readFileSync(new URL(`scenes/${id}.json`, dataDir), 'utf8')) as SceneFile;
const band = (grade: number) => (grade <= 2 ? '1-2' : grade <= 4 ? '3-4' : '5-6');

/** Grade 1~2, 3~4 and 5~6 scenes; g4-library / g5-airport / g6-lab / g6-space have an open (branching-capable) turn. */
const SCENES = ['g1-night', 'g2-food', 'g3-birthday', 'g4-hospital', 'g4-library', 'g5-airport', 'g5-camping', 'g6-lab', 'g6-space'] as const;
/** Content v3 (2026-12): two new scenes per grade. */
const SCENES_V3 = [
  'g1-pets', 'g1-garden', 'g2-can', 'g2-kitchen', 'g3-snow', 'g3-art',
  'g4-street', 'g4-hotel', 'g5-bike', 'g5-bake', 'g6-forecast', 'g6-island',
] as const;

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
  await noMicrophone(page);
});

for (const sceneId of [...SCENES, ...SCENES_V3]) {
  const meta = catalog.find((s) => s.id === sceneId);
  if (!meta) throw new Error(`no such scene ${sceneId}`);
  const file = loadSceneFile(sceneId);

  test(`${sceneId} (${meta.topic}): intro, every turn, practice and result with the matching scene strip`, async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(band(meta.grade)) });
    await page.goto(`/talk/${sceneId}`);
    await expect(talk(page)).toHaveAttribute('data-phase', 'intro');
    await page.getByTestId('talk-start').click();

    let turnId = file.start;
    let played = 0;
    while (turnId !== 'end') {
      const turn = file.turns.find((t) => t.id === turnId);
      if (!turn) throw new Error(`missing turn ${turnId}`);
      const choice = turn.kind === 'single' ? turn.answer : turn.choices?.[0];
      if (!choice) throw new Error(`no choice in ${turnId}`);
      await expect(talk(page)).toHaveAttribute('data-turn', turn.id);
      await expect(talk(page)).toHaveAttribute('data-phase', 'turn');
      await expect(talk(page)).toHaveAttribute('data-choices', 'shown');
      await waitForSettled(page.getByTestId('talk-choice').last());
      const strip = page.getByTestId('talk-scene');
      await expect(strip).toBeVisible();
      await expect(strip).toHaveAttribute('data-topic', meta.topic);
      if (played === 0) {
        await expectNoSeriousA11yViolations(page);
        // Visual check of the scene strip: SCENE_SHOTS_DIR=<dir> saves one screenshot per scene and project.
        const shotsDir = process.env.SCENE_SHOTS_DIR;
        if (shotsDir) await page.screenshot({ path: `${shotsDir}/${sceneId}-${meta.topic}-${test.info().project.name}.png`, animations: 'disabled' });
      }
      await choiceByText(page, choice.line.en).click();
      await expect(talk(page)).toHaveAttribute('data-feedback', 'correct');
      turnId = choice.next;
      played++;
      if (turnId === 'end') await expect(talk(page)).toHaveAttribute('data-phase', 'practice', { timeout: 8000 });
    }
    expect(played).toBeGreaterThan(1);

    for (const [i] of file.practice.entries()) {
      await expect(page.getByTestId('practice')).toHaveAttribute('data-index', String(i));
      await page.getByTestId('practice-done').click();
    }
    await expect(page.getByTestId('talk-result')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '3');
  });
}
