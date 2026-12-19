---
type: meta
---

vault-to-site에서 AI가 지킬 것과 목록. 사람이 읽는 설명: `README.md`.

**Obsidian 버전 하위호환 유지 (항상).** 약속한 가장 옛 버전(`COMPATIBILITY.md`)부터 최신까지 모두 동작. Obsidian이 보장하지 않는 것이 바뀌어도 빌드 실패나 노트의 빈 부분 없음 (최악이 옛 Obsidian의 모양이나 적힌 글 그대로). 테스트에서 버전이나 시험할 글을 빼서 통과시키지 않음 (일부러 남기는 차이: `test/cases.json`의 `differs`에 이유와 함께).

- 고치기 전: `COMPATIBILITY.md`.
- 코드: 버전 번호가 아니라 그 기능이 있는지(어떤 모양인지)로 가름. 보장되지 않는 것을 새로 쓰면 없을 때의 물러선 모양을 넣고 `COMPATIBILITY.md`의 표와 `test/e2e.ts`에 더함.
- 커밋 전: `npm run check`, `npm run build` 뒤 `npm run e2e`(테스트가 도는 가장 옛 버전과 `latest`, `OBSIDIAN_VERSION=<버전>`, Linux). 시간에 기댄 테스트의 실패는 다른 Obsidian 없이 다시 돌려 판단.
- push한 뒤: GitHub Actions (`gh run list`). 매주 최신 Obsidian으로 도는 실행이 실패해 있으면 알리고 고침.
- 가장 옛 버전 올리기: 사용자 결정. 올리면 `COMPATIBILITY.md`에 어느 버전이 왜 빠졌는지, `manifest.json`의 `minAppVersion`도.
- 사이트를 바꾼 뒤: README 「Browsers」의 브라우저에서 컴퓨터·휴대폰·태블릿 크기로 봄.
- 사이트의 스크립트는 실행 중에 스크립트를 더하지 않음 (노트를 읽는 법: README 「Development」의 「How the site gets its notes」).
- 줄 번호: 빌드(검색)와 사이트(줄 주소) 모두 `src/lines.ts`로 셈.
- `src/select`와 `src/build/source.ts`에 Obsidian API를 넣지 않음.
- 동작을 바꾸면 README의 그 설명과 「What it rests on」, 「What was tried, and what was not」을 맞춤.
- 버전: 마지막 자리 +1. `manifest.json`·`package.json`·`package-lock.json`을 올린 커밋 「Version X」 뒤 그 버전의 태그 → GitHub Actions가 릴리스.

목록:

- `src/`: 플러그인 코드 (`select/`: 사이트에 넣을 것 고르기, `build/`: 노트 그리기와 사이트·zip 쓰기, `ui/`: 대화상자, `viewer/`: 사이트의 스크립트·스타일·글꼴, 줄 세기, 잠금, 설정).
- `test/`: 진짜 Obsidian 안의 시험 (`e2e.ts`, 시험할 글 `cases.json`, `probe.ts`).
- `COMPATIBILITY.md`: Obsidian 버전 표와 하위호환을 지키는 방법.
- `README.md`, `LICENSE`.
- `manifest.json`, `versions.json`: Obsidian 플러그인의 정보와 버전별 최소 Obsidian 버전.
- `styles.css`: 플러그인 대화상자의 모양.
- `package.json`, `package-lock.json`, `tsconfig.json`, `esbuild.config.mjs`, `eslint.config.mjs`: 빌드·검사 설정.
