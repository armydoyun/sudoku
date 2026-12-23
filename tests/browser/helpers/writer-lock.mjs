// SAVE-02: 저장 탭 잠금에 참여하지 않는 탭(옛 버전과의 혼용). sudoku.writer 요청만 실패시켜 미지원 경로로 연다.
// 다른 잠금(sudoku.storage)은 그대로다. page.addInitScript(skipWriterLock)
export const skipWriterLock = () => {
  const manager = /** @type {any} */ (window).LockManager;
  if (!manager) return;
  const request = manager.prototype.request;
  manager.prototype.request = function (name, ...rest) {
    if (name === "sudoku.writer") return Promise.reject(new DOMException("injected", "NotSupportedError"));
    return request.call(this, name, ...rest);
  };
};
