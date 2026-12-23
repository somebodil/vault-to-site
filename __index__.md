---
type: meta
---

## 규칙

- `npm run e2e` 앞에 `npm run build`.
- 사이트를 바꾼 뒤: README 「Browsers」의 브라우저에서 컴퓨터·휴대폰·태블릿 크기로 봄.
- 사이트의 스크립트는 실행 중에 스크립트를 더하지 않음 (노트를 읽는 법: README 「Development」의 「How the site gets its notes」).
- 줄 번호: 빌드(검색)와 사이트(줄 주소) 모두 `src/lines.ts`로 셈.
- `src/select`와 `src/build/source.ts`에 Obsidian API를 넣지 않음.
- `COMPATIBILITY.md`: 고치기 전에 읽고 지킴. 고친 뒤 `OBSIDIAN_VERSION=<버전> npm run e2e`를 시험이 도는 가장 옛 버전과 `latest`로 (Linux. 시간에 기댄 실패는 다른 Obsidian 없이 다시). 가장 옛 버전은 묻고 올림.
- 플러그인이나 지은 사이트가 달라지는 수정은 마칠 때마다 릴리스까지.

## 목록

- `src/`: 플러그인 코드 (`select/`: 사이트에 넣을 것 고르기, `build/`: 노트 그리기와 사이트·zip 쓰기, `ui/`: 대화상자, `viewer/`: 사이트의 스크립트·스타일·글꼴, 줄 세기, 잠금, 설정).
- `test/`: 진짜 Obsidian 안의 시험 (`e2e.ts`, 시험할 글 `cases.json`, `probe.ts`).
- `COMPATIBILITY.md`: Obsidian 버전 표와 하위호환을 지키는 방법.
- `README.md`, `LICENSE`.
- `manifest.json`, `versions.json`: Obsidian 플러그인의 정보와 버전별 최소 Obsidian 버전.
- `styles.css`: 플러그인 대화상자의 모양.
- `package.json`, `package-lock.json`, `tsconfig.json`, `esbuild.config.mjs`, `eslint.config.mjs`: 빌드·검사 설정.
