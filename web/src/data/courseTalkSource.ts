/**
 * Bundled course conversation scenes (ADR 0022 1절): a separate list, never mixed into the elementary TalkSource.
 * Vite-only (import.meta.glob). Only index.json is in the first-screen bundle; each scene is a lazy chunk.
 */
import indexJson from './talk/course/index.json';
import type { CourseTalkIndexJson, CourseTalkMeta, LoadSceneResult, TalkSceneJson } from './talkSchema';
import type { SceneLoaders } from './talkSource';

export interface CourseTalkSource {
  listScenes(): readonly CourseTalkMeta[];
  /** Async lazy chunk. Never throws. */
  loadScene(sceneId: string): Promise<LoadSceneResult>;
}

/** Course scenes follow the grade 5~6 rules (RULE_56), so the TalkScene they become says grade 6. */
const COURSE_GRADE = 6;

export function createCourseTalkSource(index: CourseTalkIndexJson, loaders: SceneLoaders): CourseTalkSource {
  const scenes = index.scenes;
  return {
    listScenes: () => scenes,
    async loadScene(sceneId) {
      const meta = scenes.find((s) => s.id === sceneId);
      const load = meta === undefined ? undefined : loaders[`./talk/course/scenes/${meta.id}.json`];
      if (meta === undefined || load === undefined) return { ok: false, reason: 'not_found' };
      let file: TalkSceneJson;
      try {
        file = (await load()) as TalkSceneJson;
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
      return {
        ok: true,
        scene: {
          id: meta.id,
          grade: COURSE_GRADE,
          topic: meta.unitId,
          titleKo: meta.titleKo,
          titleEn: meta.titleEn,
          icon: '💬',
          order: 1,
          addedAt: '2026-12-12',
          sceneId: file.sceneId,
          start: file.start,
          turns: file.turns,
          practice: file.practice,
        },
      };
    },
  };
}

export function createBundledCourseTalkSource(): CourseTalkSource {
  const loaders = import.meta.glob('./talk/course/scenes/*.json', { import: 'default' });
  return createCourseTalkSource(indexJson as CourseTalkIndexJson, loaders);
}
