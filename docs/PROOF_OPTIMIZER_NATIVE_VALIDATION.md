# Proof Optimizer — Native Node 재현 검증 (PO-A)

## 환경

사용자가 제공한 `sudoku-docs-inference-engine-beta.zip`을 실제 실행 환경에 압축 해제하여 원본 ES Module을 Node.js v22.16.0으로 실행했다. Git clone이나 모듈 변환은 사용하지 않았다. ZIP에는 Git 메타데이터와 node_modules가 없으므로 정확한 HEAD 커밋을 ZIP 자체에서 확인할 수는 없다.

ZIP SHA-256: `d49ec6b97cf84763f3aa7a56f29f01ce474bc8758d0ca736ac340235dd46be28`.

## 실행 및 결과

| 명령 | 결과 |
| --- | --- |
| node --test tools/experiments/proof-optimizer*.test.mjs | 15/15 PASS, 143.14ms |
| node tools/experiments/proof-optimizer-benchmark.mjs | 정상 종료, 44개 기준 힌트 재현 |
| node tools/experiments/inference-phase2.mjs | 정상 종료, 실제 ESM 고정점 14개 및 70개 공급원 구성 실험 재현 |
| node tools/experiments/inference-baseline.mjs --phase2=phase2-native.jsonl | 정상 종료, 원본 29개 판 및 5개 양성 상태 중복 비교 재실행 |
| node --test tests/unit/logic.test.mjs tests/unit/hint.test.mjs tests/unit/game.test.mjs | 65/65 PASS, 22,088.60ms |

phase2-native.jsonl은 직전 inference-phase2.mjs 출력 파일이다. 위 테스트는 제품 소스 변경 없이 실행했다.

## 44개 기존 증명의 재현성

기존 proof-optimizer-fixtures.json과 native Node 수집 결과를 구조적으로 비교했다.

- 전체 coverage 배열: 동일.
- 44개 fixture의 timing 필드를 제외한 전체 데이터: 동일.
- 후보 상태, Step, 강제 추론 증명, 설명 복잡도 지표, 순서: 모두 동일.
- Forcing Chain 14개, Forcing Net 30개.
- 29개 퍼즐 중 수집기 종료 상태: solved 19, stalled 6, sample-cap 4. sample-cap은 힌트를 최대 8개 수집하고 중단한 상태이며 논리 풀이 실패로 계산하지 않는다.
- 44개 원시 강제 추론 증명은 정답을 사용하지 않는 재생 검증을 native Node에서 통과했다.

수집된 기존 힌트의 solverMs 중앙값 약 93.30ms, 최대 약 279.50ms. 단일 실행에서 얻은 값으로 향후 성능 개선의 확정 기준이나 브라우저 지연 보장은 아니다.

## 기존 2·3차 실험의 재현

| 기본 27개 해법 | 전체 50개 해법 |
| --- | --- |
| 완주 15 / 막힘 14 | 완주 23 / 막힘 6 |

14개 저장된 막힘 상태가 실제 native ESM 풀이기에서 정확히 재현됐다.

| 비교군 | basic | group | als3 | als4 | als4+gg |
| --- | ---: | ---: | ---: | ---: | ---: |
| 기본 엔진에만 막힌 8개 | 0 | 8 | 25 | 26 | 34 |
| 전체 엔진이 막힌 6개 | 0 | 0 | 0 | 0 | 0 |

70개 구성 실험에서 중단 및 검색 예산 소진은 0건이었다. 이전 독립 실험의 핵심 결론을 native Node로 확인했다. 이는 v1.2의 설명 개선 여부를 검증한 결과는 아니다.

## 재현 방법

```bash
node --test tools/experiments/proof-optimizer*.test.mjs
node tools/experiments/proof-optimizer-benchmark.mjs > po-native.json
node tools/experiments/inference-phase2.mjs > phase2-native.jsonl
node tools/experiments/inference-baseline.mjs --phase2=phase2-native.jsonl > baseline-native.jsonl
node --test tests/unit/logic.test.mjs tests/unit/hint.test.mjs tests/unit/game.test.mjs
```

## 남은 작업

- 기존 29개 코퍼스의 native ESM 재현 및 실제 44개 증명 검증은 완료했다.
- v1.2의 200개 이상 코퍼스 및 홀드아웃 확대는 미수행이다.
- PO-B의 동일 효과 목표 탐색과 대체 증명 검증은 아직 시작하지 않았다.
- devDependencies가 설치되어 있지 않으므로 전체 정규 CI, 빌드, 브라우저 테스트, lint/typecheck/format 검증은 수행하지 않았다.
- 제품 실행 코드, main, 설정 및 CI는 변경하지 않았다.

결론: ZIP 제공으로 clone 제한을 우회했고, 실제 소스에서 기존 연구의 주요 결과를 재현했다. 이제 동일 Node 환경에서 대체 증명을 검증할 수 있다.
