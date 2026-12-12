/** The data the course map screen draws (ADR 0021 4절). Pure. Access (paid/free) never changes `status`. */
import type { CourseDef } from '../../data/courseSchema';
import { nextUnit, unitStars, unitStatus, type CourseDone, type UnitStatus } from './unlock';

export type NodeAccess = 'free' | 'paid';

export interface CourseMapNode {
  readonly id: string;
  readonly title: string;
  readonly topic: string;
  readonly index: number;
  readonly status: UnitStatus;
  readonly stars: 0 | 1 | 2 | 3;
  readonly access: NodeAccess;
  /** The "continue" unit; at most one node is true. */
  readonly isNext: boolean;
}

export interface CourseMapView {
  readonly courseId: string;
  readonly title: string;
  readonly nodes: readonly CourseMapNode[];
  readonly doneCount: number;
  readonly totalCount: number;
}

export function buildCourseMap(course: CourseDef, done: CourseDone): CourseMapView {
  const next = nextUnit(course, done)?.id ?? null;
  const nodes = course.units.map<CourseMapNode>((u, index) => ({
    id: u.id,
    title: u.title,
    topic: u.topic,
    index,
    status: unitStatus(course, done, u.id) ?? 'locked',
    stars: unitStars(course, done, u.id),
    access: u.free ? 'free' : 'paid',
    isNext: u.id === next,
  }));
  return { courseId: course.id, title: course.title, nodes, doneCount: nodes.filter((n) => n.status === 'done').length, totalCount: nodes.length };
}
