/**
 * Drive the loading screen's `--loader-progress` (0–1) from the start-up
 * status line: every new status the boot writes is one stage landed, so the
 * brand mark fills from its base as the world actually loads. The curve is
 * asymptotic — start-up has no known stage count — and the opening sets the
 * final 1 (`#loading-screen.opening`).
 *
 * @param {HTMLElement} screen - `#loading-screen`.
 * @param {HTMLElement|null} status - `.loader-status`, whose text changes per stage.
 * @param {{ win?: Window }} [options]
 * @returns {() => void} Stop following the status.
 */
export function followLoaderProgress(screen, status, { win = window } = {}) {
  if (!screen || !status) return () => {};
  let stages = 0;
  let last = status.textContent;
  const set = (value) =>
    screen.style.setProperty('--loader-progress', value.toFixed(3));
  const Observer = win?.MutationObserver;
  if (typeof Observer !== 'function') return () => {};
  set(loaderProgressAt(0));
  const observer = new Observer(() => {
    const text = status.textContent;
    if (text === last) return;
    last = text;
    stages += 1;
    set(loaderProgressAt(stages));
  });
  observer.observe(status, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  return () => observer.disconnect();
}

/**
 * Fill level after `stages` status changes: a visible sliver at rest, most of
 * the peak by the fourth stage, never quite full until the opening.
 *
 * @param {number} stages
 * @returns {number}
 */
export function loaderProgressAt(stages) {
  const n = Math.max(0, Number(stages) || 0);
  return Math.min(0.94, 1 - 0.92 * 0.66 ** n);
}
