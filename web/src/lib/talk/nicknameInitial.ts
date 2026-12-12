/** First letter of the nickname (only this is shown, never the whole name). */
export function nicknameInitial(nickname: string | undefined): string {
  return Array.from((nickname ?? '').trim())[0] ?? '나';
}
