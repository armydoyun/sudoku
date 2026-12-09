# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 06A는 PR #126과 `b127138`의 이 파일, 05F는 PR #124와 `a97e9c8`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-06B — game.css 연속 구간 분리 ([설계서](../AICO_06_BLUEPRINT.md) §4 06B) |
| Status | IN PROGRESS — B1 분할 커밋, 비교·정식 검증 전 |
| Branch | `claude/aico-06b-session-2xfbf1` → `main` |
| Base SHA | `b127138`(PR #126 06A 병합, 2026-12-09). AICO-06 기준 `a97e9c8`과 CSS·HTML·JS 동일 |
| PR | 새 Draft 하나를 계속 쓴다(#126은 병합됨). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | B1 기준 워크트리 비교 → B2 분할 → 06A 후속 보완 → 정식 검증 → 최종 HEAD CI → Draft 해제. 06C·UI-03~06은 시작하지 않는다 |

## 선행 확인

- PR #126(06A) `merged`(2026-12-09 06:34Z, 병합 커밋 `b127138`), `origin/main` = `b127138`. 작업 브랜치는 그 위에서 시작했다.

## B1 — 헤더·홈·풀이 기반

- 원래 `game.css` 1~413 → `css/shell-home.css`, 415~1049 → `css/play.css`. 원본 414·1050은 구간 사이의 빈 줄이라 파일 끝 빈 줄(prettier)이 되는 대신 빌드가 파일 사이에 끼우는 `"\n"`이 같은 빈 줄을 만든다 — 이은 원문이 원본과 바이트 단위로 같다.
- 남은 `css/game.css`는 원래 1051~2125(기존 상대 위치).
- 링크 순서: tokens → base → controls → components → shell-home → play → game → print. `hint-preview.html`은 print 없이 같은 순서 + inline style.
