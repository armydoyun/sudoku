// 저장 탭 안내 화면(SAVE-02): 다른 탭이 저장 중인 문서(waiting)와 넘겨준 문서(handed)에는 이 안내만 남는다.
// 잠금·저장은 모른다. 무엇을 할지는 부른 쪽(js/start.js · js/main.js)이 정한다
import { byId as $, el } from "./dom.js";
import { button } from "./components.js";
import { hydrateIcons } from "./icons.js";

const TEXT = {
  waiting: {
    title: "다른 탭에서 열려 있어요",
    detail: "저장이 섞이지 않게 한 번에 한 탭에서만 저장해요. 여기서 이어 하면 다른 탭은 멈춰요.",
  },
  handed: {
    title: "다른 탭으로 넘겨줬어요",
    detail: "이 탭은 더 저장하지 않아요. 여기서 이어 하면 저장된 진행을 다시 열고, 다른 탭은 멈춰요.",
  },
};

/**
 * 안내만 보이게 한다: 첫 화면·게임 화면은 CSS(body[data-writer])로 빠지고, 안내 밖은 inert다
 * @param {keyof typeof TEXT} state
 * @param {() => Promise<void>} onContinue
 */
export const showWriterScreen = (state, onContinue) => {
  const resume = button({
    id: "writer-continue",
    label: "여기서 이어 하기",
    icon: "play",
    variant: "primary",
    onClick: async () => {
      resume.disabled = true;
      await onContinue();
      resume.disabled = false;
    },
  });
  const info = el("p", { class: "start-detail", role: "status" });
  const actions = el("div", { class: "actions-row" }, resume);
  const panel = el(
    "section",
    { id: "writer-panel", class: "start-panel", "aria-labelledby": "writer-title" },
    el("h2", { id: "writer-title", class: "section-title" }, TEXT[state].title),
    el("p", { class: "start-detail", role: "status" }, TEXT[state].detail),
    actions,
    info
  );
  const app = $("app");
  app.insertBefore(panel, $("menu"));
  const others = [...app.children, ...document.body.children].filter(node => node !== panel && node !== app);
  for (const node of others) /** @type {HTMLElement} */ (node).inert = true;
  document.body.dataset.writer = state;
  hydrateIcons();
  resume.focus();

  return {
    remove() {
      panel.remove();
      for (const node of others) /** @type {HTMLElement} */ (node).inert = false;
      delete document.body.dataset.writer;
    },
    /** 저장 못 한 진행이 있을 때만 @param {() => Promise<{ downloaded: boolean, complete: boolean }>} onBackup */
    offerBackup(onBackup) {
      info.textContent = "이 탭에 저장하지 못한 진행이 있어요. 백업 파일로 받아 두세요.";
      actions.append(
        button({
          id: "writer-backup",
          label: "백업 파일 받기",
          icon: "download",
          onClick: async () => {
            const { downloaded, complete } = await onBackup();
            info.textContent = !downloaded
              ? "백업 파일을 만들지 못했어요."
              : complete
                ? "백업 파일을 내려받았어요. 안전한 곳에 보관해 주세요."
                : "백업 파일을 내려받았어요. 전체 내용은 확인되지 않았어요.";
          },
        })
      );
    },
  };
};
