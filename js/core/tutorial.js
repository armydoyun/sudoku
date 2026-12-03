// 따라 하며 배우기: 처음 하는 사람이 규칙과 조작을 네 단계로 익힌다. 순수 JS.
// 단계마다 해법 연습 판(js/core/practice.js) 하나를 그대로 쓰고, 힌트 칸에 그 단계의 안내를 늘 보인다.
// 진행은 따로 저장하지 않는다 — 그 해법 연습을 한 번 이상 끝냈으면 그 단계도 끝난 것이다(백업에도 함께 담긴다).

/**
 * @typedef {{ technique: string, title: string, desc: string, guide: string }} Lesson
 *   technique: 쓰는 해법 연습 · title·desc: 단계 목록에 보일 이름과 한 줄 설명 · guide: 푸는 동안 힌트 칸에 보일 안내
 */

/** @type {ReadonlyArray<Lesson>} */
export const TUTORIAL = Object.freeze([
  {
    technique: "full-house",
    title: "규칙과 숫자 넣기",
    desc: "줄과 상자마다 1–9가 한 번씩. 빈칸이 하나 남은 곳을 채워요",
    guide:
      "가로줄·세로줄·굵은 선 상자마다 1부터 9까지 한 번씩 들어가요. 빈칸이 하나만 남은 줄이나 상자를 찾아, 빠진 숫자를 넣어 보세요. 칸을 누르고 숫자를 누르면 들어가요.",
  },
  {
    technique: "hidden-single",
    title: "숫자 하나가 갈 곳",
    desc: "한 숫자가 들어갈 수 있는 칸이 하나뿐인 곳을 찾아요",
    guide:
      "어떤 숫자를 골라, 한 줄이나 상자 안에서 그 숫자가 들어갈 수 있는 칸을 찾아요. 같은 줄·열·상자에 이미 그 숫자가 있으면 그 칸은 안 돼요. 남는 칸이 하나뿐이면 거기에 넣어요. 판 아래 숫자를 누르면 그 숫자가 놓인 칸이 모두 보여요.",
  },
  {
    technique: "naked-single",
    title: "칸 하나에 남은 숫자",
    desc: "한 칸에 들어갈 수 있는 숫자가 하나뿐인 곳을 찾아요",
    guide:
      "이번엔 칸을 하나 골라, 같은 줄·열·상자에 이미 있는 숫자를 빼 보세요. 남는 숫자가 하나뿐인 칸이 있어요. 칸마다 가능한 숫자를 작게 적어 두려면 메모 모드를 켜거나 ‘후보 채우기’를 눌러요.",
  },
  {
    technique: "pointing",
    title: "메모에서 후보 지우기와 힌트",
    desc: "숫자를 넣지 않고 메모의 후보를 지워요. 막히면 힌트를 봐요",
    guide:
      "어려운 판에서는 숫자를 바로 넣기보다 메모의 후보를 지워 나가요. 상자 안에서 한 숫자의 자리가 모두 한 줄 위에 있으면, 그 줄에서 상자 밖 칸의 그 숫자 후보를 지울 수 있어요. 막히면 ‘다음 한 수’를 눌러 판 위 근거를 차례로 보세요.",
  },
]);

/**
 * 단계 진행: 끝낸 해법 연습으로 센다
 * @param {(technique: string) => boolean} isDone 그 해법 연습을 한 번 이상 끝냈는가
 * @returns {{ done: boolean[], count: number, next: number }} next: 아직 안 끝낸 첫 단계(다 끝냈으면 0)
 */
export const tutorialProgress = isDone => {
  const done = TUTORIAL.map(lesson => isDone(lesson.technique));
  const next = done.indexOf(false);
  return { done, count: done.filter(Boolean).length, next: next < 0 ? 0 : next };
};
