# Phase B 저장 데이터 안내

UTF-8 JSON/JSONL이다. JSONL은 한 줄에 JSON 객체 하나다. 회귀용 개발 44개와 진단에 사용한 홀드아웃 121개는 `data/samples.jsonl`에 들어 있다. 데이터는 통합 커밋에서 검증해 둔 165개 스냅샷을 재사용했고, 최소 proof와 개별 삭제 실패 및 장면 객체는 기존 로컬 실험·설명기를 재실행해 직렬화했다.

## 샘플과 퍼즐 연결

| 필드 | 의미 |
|---|---|
| `id`, `cohort` | 고유 표본 키 및 baseline/holdout. 개발 표본 ID는 연구의 이름:단계, 홀드아웃 ID는 파일명:1부터 센 줄 번호. |
| `puzzleRef` | development는 `data/development-puzzles.jsonl`의 name, analysis-corpus는 `tests/fixtures/forcing-holdout.json`의 source·line. 대상의 `puzzle`은 최초 81자리 문자열이다. |
| `collectionStepIndex` | 당시 수집기가 기록한 0부터 센 논리 단계. 당시 코퍼스 커버리지는 `data/collection.json`에 있다. |
| `family` | 홀드아웃 수집기에 사용된 해결판 불변 서명의 SHA-256. 개발 fixture는 같은 규칙의 해시가 당시 저장되지 않아 null이다. |
| `board`, `candidateMasks` | 실제 후보 스냅샷의 81자리 값과 길이 81의 내부 후보 비트마스크. 0은 빈 값 또는 후보 없음이며 후보 비트 `1 << (digit - 1)`을 사용한다. |
| `notes` | `same-as-candidate-masks`는 재현 실험에서 game.notes를 candidateMasks 복사본으로 놓았다는 뜻이다. 별도 사용자 입력 메모 이력은 수집하지 않았다. |
| `originalStep`, `simplifiedStep` | 제품 Step 전체와 `forcing` 또는 `forcingNet` proof 포함. simplifiedStep이 null이면 원본과 정확히 동일하다. |
| `minimumProof` | 원본의 동일 효과·가정·분기·모순에 대한 최소 부분수열 실험 proof. null이면 simplifiedStep의 proof와 동일하며, simplifiedStep도 null이면 원본 proof와 동일하다. |
| `detailedFrames.original`, `detailedFrames.simplified` | 정렬된 상세 장면 ID. simplified 배열이 null이면 original을 재사용한다. |
| `metrics` | 세 proof의 장면·가상 배치·branch trace·가정 개수. 가상 배치 개수는 가정을 포함하므로 싱글 수는 placements − assumptions다. 감소량은 원본 대비 제품 간소화 기준. blockers/carried는 독립 검사 기록이다. |
| `operation` | 제품 상태, 삭제 시도·순회 수와 시도 한도. visits/gridCopies는 original/deletion/final별 계측 수다. rejectionCounts는 후보 삭제를 거부한 첫 관측 사유의 누계다. |
| `retained` | 최종 제품 proof에 남은 각 배치의 trace(0은 root, 1·2는 branch), 그 trace 내 인덱스, [cell,digit], unit 및 단독 삭제 검사 결과. 첫 가정은 fixed-assumption이다. |

`data/detailed-frames.jsonl`의 각 `id`는 직렬화된 frame의 SHA-256이다. `frame`에는 제품 `explainStepForDetail`이 반환한 text, visual과 선택적 part 등의 JSON 표현을 한 번만 저장한다. JavaScript의 undefined 프로퍼티는 JSON 규칙에 따라 생략한다. 순서 복원에 sample의 장면 ID 배열을 사용한다. 최소 proof의 별도 장면 배열, 중간 UI DOM·픽셀, 실제 사용자 메모 이력은 저장 항목에 없으며 최소 proof의 장면은 같은 생성기로 다시 만들 수 있다.

거부 사유는 `naked-single`/ `hidden-single`(후속 싱글 실패), `terminal-cell`/ `terminal-unit`(지정 모순 실패), `split-choices`(두 선택의 완전성 상실) 등이다. 남은 배치의 이유는 현재 최종 proof에서 한 배치씩 뺐을 때 가장 먼저 드러난 문제다. 그 배치가 다른 허용 가능한 부분수열에도 반드시 포함된다는 뜻은 아니며, 복수 배치 삭제가 가능한지는 최소 proof 실험을 본다. 가정·분기 모양은 고정돼 있다.

## 분석용 코퍼스 200개

커밋된 `tests/fixtures/forcing-holdout.json`이 단일 원본이고 SHA-256은 `cc384a3363db3fd0ddd8ed6430b2fd753ba40e40709b81e973c9a03dec735e2f`다. **이미 결과를 본 200개이며 미사용 독립 평가에 사용하지 않는다.** 121개 적격, 63개 적격 G 전에 막힘, 16개 적격 G 없이 완료됐다. 단위는 퍼즐마다 기존 G가 처음 반환한 대상 해법 하나다. `tools/verify-forcing-holdout.mjs`가 수집·검증한다.

`scripts/select-corpus.mjs`는 [Tdoku data.zip의 고정 커밋](https://github.com/t-dillon/tdoku/blob/af426180dc53aef89b82868e7b3fdfcf42165654/data.zip)에서 보존한 세 원본 텍스트를 읽는다. 1106에서 90개, 1905 11+에서 80개, top1465에서 30개를 택했다. 출처 안에서 salt `sudoku-phase-b-holdout-v1:`을 붙인 숫자열 SHA-256 순으로 결정했다. 개발 원본 27개와 이미 고른 판을 기준으로 동일 판, 원시 단서 값 차이 6칸 이하, 동일 단서 위치 분포, 동일 해결판 분포 및 유일 해 불성립을 제외했다. 단서 서명은 행·열·상자의 수 분포, 해결판 서명은 행쌍의 같은 숫자가 대응하는 열 스택 분포 등을 숫자 치환·대칭에 대해 정렬한 분류 휴리스틱이다. 유사 퍼즐을 보수적으로 제외하는 방법이며 실제 제작 계보나 완전한 동형 판별 결과를 저장한 것이 아니다. 원본 파일과 라이선스는 `legacy/sources/`에 있다. 개발 원본의 외부 출처 세부사항은 확정할 수 있는 범위에서 [PO-A 기록](legacy/docs/PROOF_OPTIMIZER_PO_A_RESULTS.md)과 원 연구 fixture의 이름을 사용했다.

## 보존 범위

현재 계측 원시 CSV 대체 형식은 `measurements/`의 JSON이며 단위는 ms다. 이전 통합 전 실행 및 CI와 병행한 첫 비교는 잔존 요약과 알려진 종료 로그를 보존했다. 그 실행의 개별 시간값은 기록하지 않았거나 같은 scratch 경로에 후속 단독 실행이 덮어써 회수하지 못했다. 원 연구 fixture의 당시 저장된 행별 시간·메트릭과 전체 원본은 `legacy/tools/experiments/proof-optimizer-fixtures.json`에 있다. 원문에는 초기 fixture 수집 런타임 메타데이터가 포함된다.
