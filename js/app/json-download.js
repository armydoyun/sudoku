/** Request a browser download. @param {string} text @param {string} filename @param {AbortSignal} [signal] */
export function requestJsonDownload(text, filename, signal) {
  if (signal?.aborted) return false;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  let link;
  let clicked = false;
  try {
    link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    if (signal?.aborted) return false;
    link.click();
    clicked = true;
    return true;
  } finally {
    if (clicked) setTimeout(() => URL.revokeObjectURL(url), 10_000);
    else URL.revokeObjectURL(url);
    link?.remove();
  }
}
