// Only the isolated D4 entry supplies this dialog. Each new step retires the
// previous controls, including delayed file-picker events and armed confirmations.
import { button, confirmButton, fileButton } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";

const states = { pending: "결과 미확정", committed: "저장 완료", noop: "변경 없음", revoked: "취소됨" };
const help = text => {
  const line = el("p", { class: "field-help", text });
  // IDs and outcome codes can be 128 unbroken characters.
  line.style.overflowWrap = "anywhere";
  return line;
};
const describe = ({ id, tab, state, outcome, rev }) =>
  `작업 ${JSON.stringify(id)} · 탭 ${JSON.stringify(tab)} · ${states[state]}${rev ? " · 저장 번호 " + rev.n : ""}${outcome !== undefined ? " · 결과 " + JSON.stringify(outcome) : ""}`;

/** @param {(active:()=>boolean)=>ReturnType<typeof import("../app/save-review.js").createReview>} create
 * @param {number} limit */
export function openReview(create, limit) {
  const dialog = el("dialog", { id: "save-review", class: "dialog" });
  const notice = el("p", { class: "notice-slot", role: "status" });
  document.body.append(dialog);
  const active = () => dialog.open && dialog.isConnected;
  const review = create(active);
  let step = 0;
  let busy = false;
  function draw(title, lines, buttons) {
    step++;
    notice.textContent = "";
    const body = el("div", {}, ...lines.map(help), el("div", { class: "save-actions" }, ...buttons));
    fillDialog(dialog, { title, body, notice, actions: [], closeId: "review-close", closeLabel: "닫기" });
    const heading = dialog.querySelector("h2");
    if (heading) {
      heading.tabIndex = -1;
      if (active()) heading.focus();
    }
    body.scrollTop = 0;
  }
  async function run(task, decision = false) {
    if (!active() || busy) return;
    busy = true;
    notice.textContent = "확인 중이에요.";
    try {
      await task();
    } catch (error) {
      if (active())
        start(
          error?.code === "own-operation"
            ? "이 탭이 처리 중인 작업은 정리할 수 없어요."
            : decision
              ? "처리 결과를 확인할 수 없어요. 다시 실행하지 말고 현재 기록을 조회해 주세요."
              : "자료나 상태를 확인하지 못했어요. 정리를 보류해요."
        );
    } finally {
      busy = false;
    }
  }
  function start(message = "") {
    const download = button({
      id: "review-download",
      label: "복구 파일 받기",
      onClick: () =>
        run(async () => {
          const issued = await review.download();
          const round = step + 1;
          const picker = fileButton({
            id: "review-file",
            label: "받은 파일 고르기",
            accept: ".json,application/json",
            onFile: file => {
              if (round !== step) return;
              void run(async () => {
                const expected = await review.verify(file, issued);
                if (active() && round === step) list(expected);
              });
            },
          });
          if (active())
            draw(
              "복구 파일 대조",
              ["방금 요청한 파일을 다시 골라 주세요. 일반 백업이나 이전 파일은 사용할 수 없어요."],
              [picker, back()]
            );
        }),
    });
    draw(
      "이전 저장 확인",
      [
        message,
        "다른 탭도 입력을 멈추고 탭마다 미저장 진행을 따로 받아 두세요. 다운로드 요청과 파일 재선택은 장기 보관이나 다른 탭의 진행 보존을 보장하지 않아요.",
        "정리를 확정하면 이 탭의 저장은 계속 멈춰요. 정리해도 미저장 입력은 저장되지 않아요. 이 탭은 열어 두세요.",
      ].filter(Boolean),
      [
        download,
        button({
          id: "review-inspect",
          label: "현재 기록 조회",
          onClick: () =>
            run(async () => {
              const expected = await review.inspect();
              if (active()) summary(expected, "현재 기록만 조회했어요. 이전 요청의 성공 여부는 알 수 없어요.", true);
            }),
        }),
      ]
    );
  }
  const back = () =>
    button({
      label: "처음으로",
      onClick: () => {
        if (!busy) start();
      },
    });
  function summary(expected, message, show = false) {
    const count = expected.intents.length;
    const actions = [back()];
    if (count < limit)
      actions.push(
        button({
          id: "review-resume",
          label: "저장본 새 탭에서 열기",
          onClick: () =>
            run(async () => {
              await review.resume(expected);
              notice.textContent = "새 탭을 요청했어요. 열리지 않으면 팝업 설정을 확인하세요.";
            }),
        })
      );
    draw(
      "저장 확인 항목",
      [
        message,
        `${count} / ${limit}개. ${count >= limit ? "자리가 없어 저장을 멈췄어요." : "새 탭에서 저장된 판만 열 수 있어요. 이 탭의 미저장 진행은 그대로 남아요."}`,
        ...(show ? expected.intents.map(row => describe(row.value)) : []),
      ],
      actions
    );
  }
  function list(expected) {
    draw(
      "정리할 한 건 선택",
      ["취소해도 자리가 늘지 않아요. 종료 기록 삭제에는 새 파일 대조가 필요해요."],
      [
        back(),
        ...expected.intents.map(({ value }) =>
          button({
            wrap: true,
            label: describe(value),
            "data-record": value.id,
            onClick: () => choose(expected, value),
          })
        ),
      ]
    );
  }
  function choose(expected, value) {
    const pending = value.state === "pending";
    const round = step + 1;
    draw(
      pending ? "저장 취소 확인" : "종료 기록 삭제 확인",
      [
        describe(value),
        "확정 직후 다른 탭이 저장 자료를 바꾸면 결과 확인이 멈출 수 있어요. 이미 처리된 작업은 되돌릴 수 없어요.",
        pending
          ? "다른 탭이 아직 저장 중일 수 있어요. 이 작업의 향후 저장을 포기해요. 취소 기록은 남고 자리는 늘지 않아요."
          : "이 작업의 결과를 입증할 기록을 영구히 지워요. 다른 탭에서 결과를 확인하지 못할 수 있어요.",
      ],
      [
        back(),
        confirmButton({
          id: pending ? "review-revoke" : "review-delete",
          label: pending ? "저장 취소" : "기록 삭제",
          confirmLabel: pending ? "정말 취소" : "정말 삭제",
          onConfirm: () => {
            if (round !== step) return;
            void run(async () => {
              const after = await review.settle(expected, value.id);
              if (active())
                summary(
                  after,
                  pending
                    ? "취소 기록을 확인했어요. 자리는 늘지 않았어요. 삭제하려면 처음부터 파일을 새로 받아 대조하세요."
                    : "선택한 종료 기록 한 건을 삭제했어요. 미저장 진행은 저장되지 않았어요."
                );
            }, true);
          },
        }),
      ]
    );
  }
  dialog.addEventListener(
    "close",
    () => {
      dialog.remove();
      document.getElementById("review-open")?.focus();
    },
    { once: true }
  );
  start();
  dialog.showModal();
}
