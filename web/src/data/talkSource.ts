/**
 * Bundled conversation scenes (ADR 0010 1절), the same shape as PackSource. Vite-only (import.meta.glob):
 * lib/ must not import this file. Only talk/catalog.json is in the first-screen bundle; each scene is a lazy chunk.
 */
import catalogJson from './talk/catalog.json';
import type { Grade } from '../lib/grade';
import { scenesForGrade } from '../lib/talk/pick';
import type { LoadSceneResult, TalkCatalogJson, TalkSceneJson, TalkSceneMeta } from './talkSchema';

export interface TalkSource {
  /** Sync: sorted by grade, then order. With a grade: that child's scenes (scenesForGrade: same mood group, own year first). */
  listScenes(grade?: Grade): readonly TalkSceneMeta[];
  /** Async lazy chunk. Never throws. */
  loadScene(sceneId: string): Promise<LoadSceneResult>;
}

/** Lazy loaders keyed by module path, e.g. `./talk/scenes/g3-hello.json`. */
export type SceneLoaders = Readonly<Record<string, () => Promise<unknown>>>;

/** Builds a TalkSource from an already validated catalog (talk.test.ts enforces correctness in CI). */
export function createTalkSource(catalog: TalkCatalogJson, loaders: SceneLoaders): TalkSource {
  const scenes = [...catalog.scenes].sort((a, b) => a.grade - b.grade || a.order - b.order);
  return {
    listScenes(grade) {
      return grade === undefined ? scenes : scenesForGrade(scenes, grade);
    },
    async loadScene(sceneId) {
      const meta = scenes.find((s) => s.id === sceneId);
      const load = meta === undefined ? undefined : loaders[`./talk/scenes/${meta.id}.json`];
      if (meta === undefined || load === undefined) return { ok: false, reason: 'not_found' };
      let file: TalkSceneJson;
      try {
        file = (await load()) as TalkSceneJson;
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
      return {
        ok: true,
        scene: { ...meta, sceneId: file.sceneId, start: file.start, turns: file.turns, practice: file.practice },
      };
    },
  };
}

export function createBundledTalkSource(): TalkSource {
  const loaders = import.meta.glob('./talk/scenes/*.json', { import: 'default' });
  return createTalkSource(catalogJson as TalkCatalogJson, loaders);
}
