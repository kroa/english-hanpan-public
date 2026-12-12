/**
 * Support ("개발 응원하기") links, one place only (명세 5절·ADR 0015 6절). Empty = the card stays hidden. The 1st release has no support
 * card at all (정책 결정), so nothing renders from this yet. Child screens must never import this file.
 */
export const SUPPORT_LINKS = { kakaopay: '', toss: '' } as const;

export function hasSupportLinks(links: Readonly<Record<string, string>> = SUPPORT_LINKS): boolean {
  return Object.values(links).some((v) => v.startsWith('https://'));
}
