let cancelAlignment: (() => void) | undefined;

export function alignPlayer(player: HTMLElement | null) {
  cancelAlignment?.();
  if (!player || document.fullscreenElement) return;
  const rect = player.getBoundingClientRect();
  const header = document.querySelector<HTMLElement>("header.fixed");
  const viewport = window.visualViewport;
  const offset = viewport?.offsetTop ?? 0;
  const top = Math.max(offset, header?.getBoundingClientRect().bottom ?? 0);
  const bottom = offset + (viewport?.height ?? window.innerHeight);
  const distance = rect.top - top;
  if (!rect.height || Math.abs(distance) < 1 || (distance >= 0 && rect.bottom <= bottom)) return;

  const start = window.scrollY;
  const duration = Math.min(290, 170 + Math.abs(distance) * 0.18);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo({ top: start + distance, behavior: "instant" });
    return;
  }

  const events = new AbortController();
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    events.abort();
    cancelAlignment = undefined;
  };
  cancelAlignment = stop;
  for (const event of ["touchstart", "wheel", "pointerdown", "keydown", "orientationchange"]) {
    window.addEventListener(event, stop, { passive: true, signal: events.signal });
  }
  const started = performance.now();
  function tick(now: number) {
    if (document.fullscreenElement) return stop();
    const t = Math.max(0, Math.min(1, (now - started) / duration));
    const ease = t * t * (3 - 2 * t);
    window.scrollTo({ top: start + distance * ease, behavior: "instant" });
    if (t < 1) frame = requestAnimationFrame(tick);
    else stop();
  }
  frame = requestAnimationFrame(tick);
}
