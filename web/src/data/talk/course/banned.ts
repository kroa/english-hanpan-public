/**
 * Words that must never appear in a course conversation line (ADR 0022 3절): romance and violence.
 * English entries match whole words, case-insensitive; Korean entries match as substrings.
 * Draft by the content team, to be checked by security. Not a replacement for human review.
 */
export const BANNED_EN: readonly string[] = [
  'kiss', 'kisses', 'kissed', 'dating', 'go on a date', 'going on a date', 'boyfriend', 'girlfriend', 'crush', 'romantic', 'romance', 'sexy', 'sex', 'naked', 'lover', 'love you',
  'kill', 'kills', 'killed', 'murder', 'fight', 'fights', 'fighting', 'hit', 'punch', 'weapon', 'gun', 'knife', 'blood', 'bomb', 'shoot', 'stab', 'beat up', 'hurt you',
];

export const BANNED_KO: readonly string[] = [
  '연애', '사귀', '남자친구', '여자'+'친구', '남친', '여친', '고백', '키스', '뽀뽀', '데이트', '섹시', '야한', '사랑해',
  '죽여', '죽이', '살인', '폭력', '때리', '싸우', '싸움', '무기', '총기', '칼날', '피가', '폭탄', '찌르',
];
