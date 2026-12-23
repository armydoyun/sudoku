# SAVE-01D4-5 독립 검증

## CP1 · 계획과 작업 범위

원격 main과 깨끗한 작업본 `259f7ed3af41b55b27cbef668b46688617c8d8d5` (#160 병합), 열린 PR 0건에서 시작했다. [기준 CI](https://github.com/armydoyun/sudoku/actions/runs/51235550883)와 [Pages](https://github.com/armydoyun/sudoku/actions/runs/51236518396)의 성공을 별도 확인했다. [R0 §6](SAVE_01D4_RESIDUAL_RISK_PLAN.md#6-d4-5-독립-종료-기준과-잔여-위험-대장)과 [설계 §§9·14·15](SAVE_01D4_DESIGN.md)를 따른다.

- Draft 개설 후 동일 제품 소스로 공개 HTML·Pages, D4 및 격리 R3를 빌드하고 해시와 실제 진입을 확인한다. 공개 기본 LS 유지와 전환 코드 배제, 원문·복구·화면 회귀를 확인한다.
- R1~3 실패·경합·철회와 네이티브 BFCache를 재검증한다. 기존 D′의 marker·legacy 외에 G만 바뀌는 경우를 추가한다. 접수한 ID와 epoch, 이후 쓰기, 파일 출처, 새 문서 보류를 구별한다.
- 별도 compat와 엔진 가용성, D2 비용, 격리 변이와 원복을 기록한다. 전체 PR CI와 조율자 독립 검토를 별도 관문으로 둔다.
- 실측·기존 근거·코드·미검증을 구분한다. 제품 변경, 공개 선배포, 활성화, 위험 수용 및 병합은 범위 밖이다.

## CP2 · 실제 진입과 네이티브 경계 보강

[Draft #161](https://github.com/armydoyun/sudoku/pull/161) 개설 후 CP1 `f76ba01`의 [산출물](evidence/save-01d4/final/artifacts.txt)과 [임시 사본 변이·원복](evidence/save-01d4/final/mutations.txt)을 기록했다. G만 제거한 일반 복귀, 미복귀 새 문서 ID·탐색·자기 정산 외 쓰기 금지, SIGKILL 전 G 호출과 재시작 후 실제 잔존 여부, 계측 문서의 본문 해시를 추가 대조한다.

## CP3 · G의 재시작 관측

[compat](evidence/save-01d4/final/compat.txt) 29/30. L1 공개 HTML을 열기 전에 관리 정책으로 중단했다. [네이티브](evidence/save-01d4/final/native.txt) M5에서 marker 직전 SIGKILL 후 G도 사라졌다. DB가 남아 두 번 모두 보류했다. [G 표적](evidence/save-01d4/final/g-check.txt)에서 추가한 실제 본문 해시도 일치했다. 전환 성공과 첫 입력 정산 뒤 같은 현상이 가능한지 [별도 진단](../tests/compat/d4-crash.mjs)으로 조사한다. 이 시점의 새 증거 스크립트 ESLint 오류(console)는 Node 내장 모듈을 직접 가져와 수정했다.

## CP4 · 두 가지 추가 관측

[혼합 원문](evidence/save-01d4/final/mixed.txt)과 [종료 후 재시작](evidence/save-01d4/final/crash.txt), [M5 방문 식별](evidence/save-01d4/final/m5.txt), [D2 재측정](evidence/save-01d4/final/d2.ndjson.gz)을 남겼다. 첫 진단의 경로만으로는 요청한 방문을 특정할 수 없었다. 같은 D4를 제공하는 peer 경로와 매번 새 방문 표식을 사용했다. 저장소 바깥 UI 설정과 손상 원문의 백업 차이를 아래에서 분리한다.
