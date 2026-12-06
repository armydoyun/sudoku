# Proof Optimizer — 힌트 미리보기 및 적용 검증

## 범위와 환경

사용자가 제공한 저장소 ZIP 및 PO-B 연구 파일을 이용했다. 제품 소스 및 main을 변경하지 않았다. 원본 강제 추론과 검증된 간소화 trace를 동일한 후보 상태에서 비교한다. 복합 함의 그래프의 새 증명 렌더링은 이번 범위가 아니다.

- Node v22.16.0, Chromium 144.0.7559.96, Python Playwright 1.57.0, TypeScript 5.8.3.
- 브라우저 관리 정책으로 localhost 이동도 ERR_BLOCKED_BY_ADMINISTRATOR가 발생했다. 정책을 변경하지 않았다.
- 실제 index.html/hint-preview.html의 마크업과 CSS, 기존 UI 모듈을 로컬 메모리에서 로드했다. 브라우저용 연구 어댑터는 TypeScript의 CommonJS 변환을 이용하며 기존 미리보기의 입력 판과 hash 처리만 테스트용으로 대체한다. 일반 게임은 실제 mountGame과 findNextStep을 사용한다. requestHint에 한해 원래 결론을 다시 계산하고 기준 scene과 완전히 일치할 경우 간소화 scene으로 교체하는 어댑터를 사용했다. 저장·화면 전환 callback은 연구용이다.
- 따라서 실제 브라우저 DOM/레이아웃/게임 UI 동작을 검증했지만 원본 URL 접근, native browser ESM, Worker 메시지 전달, 실제 localStorage 저장 및 배포 빌드의 E2E 테스트는 아니다.

## 재현 파일

| 파일 | 실행 파일의 Git blob SHA |
| --- | --- |
| tools/experiments/proof-optimizer-preview-data.mjs | 8e2c362cd5be9f8721f9537646412a7e7a4cb112 |
| tools/experiments/proof-optimizer-preview-bundle.cjs | b292a94efbb5837af70989af50967f7a2cb62748 |
| tools/experiments/proof-optimizer-preview-browser.py | 40a5a61e27d78553c8cc7f5f545740bda32256b0 |

세 파일 모두 로컬 실행 파일의 Git blob SHA와 원격 커밋 파일이 일치한다. 첫 두 사례와 마지막 사례를 별도 실행한 결과를 합산했다. 첫 실행 중 모바일 overflow 검사에서 멈춘 뒤 이를 기록형 검사로 변경했고, 이후 검사 호출을 묶어 동일한 조건을 비교하도록 수정했다. 따라서 전체 24개 구성의 완료 결과는 두 실행에 걸쳐 확보했다.

```bash
node tools/experiments/proof-optimizer-preview-data.mjs > preview-data.json
# 프로젝트의 TypeScript devDependency 또는 설치된 TypeScript 필요.
# Python Playwright 및 Chromium 필요. CHROMIUM 환경변수로 실행 파일 지정 가능.
PREVIEW_DATA=preview-data.json python tools/experiments/proof-optimizer-preview-browser.py
# PREVIEW_PICKS 환경변수로 개별 사례 선택 가능.
```

## 1. Native Node 전체 44개 비교

- 기존 findNextStep이 44개 저장된 기준 scene(기존 Step 및 후보 마스크)을 정확히 재현.
- 원본 및 간소화 Step의 명시적 효과 동일, 간소화 증명 재생 유효.
- 원본/간소화 각 44개 상세·요약 설명 생성. 상세 2,770장면(1,546+1,224) 및 요약 176장면에서 강조 후보가 원래 활성 후보인지 검사하고 마지막 장면의 제거 대상 일치 확인.
- 44개 전부 원본/간소화 applyHintStep의 판·후보 상태 일치. 각각 단일 history 항목 생성, Undo/Redo로 정확한 이전/적용 상태 복원.
- 이 실험의 게임 상태는 기준 후보 마스크를 notes로 갖는다. 메모가 없는 칸에서 H를 적용하는 문제는 범위 밖이다.

## 2. 브라우저 비교 결과

| 사례 | 종류 | 상세 장면 원본→간소화 |
| --- | --- | --- |
| top95-7:22 | Forcing Chain | 11→10 |
| hardest-2:6 | Forcing Net (분기 없음) | 26→12 |
| Easter Monster:4 | Forcing Net (분기 있음) | 51→35 |

각 사례에 대해 원본/간소화 × 1280x900/390x844 × 개발용 미리보기/일반 게임 = 총 24개 구성. 개발용 미리보기 12개, 게임 12개. 상세 장면 580개(미리보기 290개, 게임 290개)를 DOM에서 비교했다. 추가 모드 전환/장면 점프 검사는 이 수에 포함하지 않았다.

- 개발용 미리보기: 장면 수, 문장, 실제 후보 표시의 위치·숫자·역할 일치, 결과만 전환 후 마지막 제거 대상 일치. 가로 넘침 미검출.
- 게임: 모든 상세 장면의 문장·후보 강조 일치, 실제 격자 오버레이 위치 오차 1px 이내, 현재/전체 장면 번호 및 타임라인 aria 값 일치. 상세→요약→상세, 이전 장면, Home/End, 결과로 건너뛰기, 마지막 장면 전 적용 비활성화 검사.
- 12개 게임 구성 전부 미리보기 조작 중 게임 판·메모 불변, 적용 결과 동일, history 1개, Undo/Redo 정상, pageerror 없음.
- 단, 아래 가로 넘침 결함 때문에 전체 UI 검증을 무조건 PASS로 표시하지 않는다.

## 3. 별도 발견: 모바일 타임라인 툴팁 overflow

390px 화면에서 타임라인을 키보드 End로 이동할 때 실제 documentElement.scrollWidth가 화면보다 커졌다. 넘치는 DOM의 최우측 요소는 모두 #hint-timeline-tip이었다.

| 사례 | 원본 scrollWidth | 간소화 scrollWidth |
| --- | ---: | ---: |
| top95-7:22 | 418px | 417px |
| hardest-2:6 | 404px | 397px |
| Easter Monster:4 | 449px | 448px |

세 사례의 원본과 간소화 총 6개 게임 구성에서 재현됐다. 1280px 화면에서는 미검출. 원본에도 존재하므로 간소화 때문에 새로 발생한 회귀라고 볼 수 없다. 타임라인 showTip에서 툴팁 실제 폭과 화면 위치를 재는 방식, CSS의 모바일 툴팁 배치를 함께 확인할 필요가 있다. 이번에는 제품 UI 코드를 수정하지 않았으며 원인 수정 및 정규 브라우저 E2E 재검증은 별도 작업이다. 보고서는 넘침을 숨기지 않고 브라우저 실행 파일이 해당 요소와 폭을 JSON으로 기록하도록 한다.

## 4. 결론 및 남은 검증

기존 Step과 설명 생성기를 그대로 이용한 증명 간소화는 테스트 범위에서 실제 미리보기/게임 UI와 호환된다. 별도 증명용 UI를 만들지 않아도 기존 힌트의 장면이 줄어들고 효과가 보존되는 것이 확인됐다. 다만 이는 설명의 논리적·시각적 일관성 검증이며 사람의 이해도 향상을 직접 측정한 결과는 아니다.

남은 작업: 모바일 타임라인 결함 수정, 실제 URL/Worker/저장 및 전체 CI 테스트, G의 제품 통합 정책·설정, H의 여러 단계 전제 및 메모 없는 칸 적용, 학습 모드 제외, 홀드아웃·사용자 평가. 현재 별도 제품 적용 및 PR 생성은 하지 않았다.
