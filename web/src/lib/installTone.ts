import type { GradeBand } from './grade';

/** Install button text per band (install-button.md 3절). null = icon only (1~2학년). */
export const INSTALL_LABEL: Readonly<Record<GradeBand, string | null>> = {
  '1-2': null,
  '3-4': '앱으로 설치',
  '5-6': '홈 화면에 앱 설치',
};

/** The three iOS "add to home screen" steps. 1~2학년 get shorter lines (install-button.md 5절). */
export const IOS_STEPS: Readonly<Record<GradeBand, readonly [string, string, string]>> = {
  '1-2': ['공유 버튼을 눌러요', '‘홈 화면에 추가’를 눌러요', '‘추가’를 누르면 끝!'],
  '3-4': ['아래 공유 버튼(네모에 위쪽 화살표)을 눌러요', '‘홈 화면에 추가’를 찾아 눌러요', '오른쪽 위 ‘추가’를 누르면 끝!'],
  '5-6': ['아래 공유 버튼(네모에 위쪽 화살표)을 눌러요', '‘홈 화면에 추가’를 찾아 눌러요', '오른쪽 위 ‘추가’를 누르면 끝!'],
};
