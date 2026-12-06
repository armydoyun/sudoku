# Phase B 검증 데이터

`forcing-hints.jsonl`은 연구 fixture 44개에서 제품 회귀에 필요한 퍼즐, 값, 후보, 원본 Step 및 장면 수만 추렸다. 출처는 연구 커밋의 [원본 fixture](https://github.com/armydoyun/sudoku/blob/965ab942a764bec1b4c139cdc0e63448c16eaade/tools/experiments/proof-optimizer-fixtures.json)다.

`forcing-holdout.json`에는 [Tdoku data.zip](https://github.com/t-dillon/tdoku/blob/af426180dc53aef89b82868e7b3fdfcf42165654/data.zip)의 200개 고정 퍼즐과 원본 파일·줄 번호가 있다. 표본은 HardestDatabase110626 90개, Forum Hardest 1905 11+ 80개, magictour top1465 30개다. 출처별로 숫자열의 SHA-256 값(`sudoku-phase-b-holdout-v1:` 접두사)을 정렬해 순서대로 골랐다. 개발 코퍼스의 27개 원본 퍼즐, 이미 선택한 퍼즐과 동일하거나 좌표상 단서 값이 6칸 이하 차이 나는 퍼즐, 유일 해가 없는 퍼즐은 제외했다. 단서 위치의 행·열·상자 분포 및 해의 같은 숫자 위치 분포를 비교해, 스도쿠 대칭 변환에서 동일한 서명을 갖는 퍼즐도 제외했다. 이 서명은 대칭인 퍼즐을 함께 묶고 일부 다른 퍼즐도 함께 제외할 수 있다. 퍼즐 제작의 계보는 따로 확인하지 않았다.

홀드아웃 파일의 SHA-256은 `cc384a3363db3fd0ddd8ed6430b2fd753ba40e40709b81e973c9a03dec735e2f`다. 홀드아웃의 검증 단위는 퍼즐별 첫 적격 G 힌트 하나다. 간소화 결과를 평가하기 전에 표본과 설계서의 20%·25% 기준을 고정했다. `node tools/verify-forcing-holdout.mjs <results.json>`은 200개 퍼즐에서 표본을 다시 찾고 보존 및 근거를 검사한다. 합격 기준에 미달하면 요약과 표본을 출력한 뒤 종료 코드 1을 반환한다.

## Tdoku license

BSD 2-Clause License

Copyright (c) 2019, Tom Dillon
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
