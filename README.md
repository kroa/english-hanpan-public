# 영어한판 (English Hanpan)

초등학생을 위한 게임형 영어 단어 학습 웹앱입니다. "One more round!"

모바일 브라우저에서 쓰는 PWA이며, 단어팩과 여러 가지 게임으로 영어 단어를 놀이처럼 익힙니다.

## 설치와 실행
- 요구: Node 22
- `npm ci`
- 개발 서버: `npm run dev`
- 프론트와 API를 함께 실행: `npm run dev:full` (http://localhost:8787)
- 검사: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`

구조: `web/`(프론트엔드, React + Vite) -> `shared/`(API 타입) <- `worker/`(Cloudflare Worker).

## 저작권과 이용 범위
- 이 저장소는 열람용 사본입니다. 코드와 콘텐츠(단어팩, 문장, 회화 대본)를 포함한 모든 권리는 KROA에게 있으며(All rights reserved), 복제·수정·재배포·상업 이용·AI 학습 데이터 사용을 허락하지 않습니다. 자세한 내용은 `LICENSE`를 보세요.
- "영어한판"이라는 이름, 마스코트, 로고는 상표·이미지로 사용할 수 없습니다.
- 콘텐츠는 직접 창작한 것이며 교과서 본문을 사용하지 않았습니다 (`web/src/data/COPYRIGHT.md`).

## 기여
외부 기여(Pull Request)는 받지 않습니다. 이 저장소는 비공개 원본에서 일방향으로 동기화되며, 이곳에 직접 올린 변경은 반영되지 않습니다.
