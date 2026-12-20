export function alignPlayer(player: HTMLElement | null) {
  if (!player || document.fullscreenElement) return;
  const rect = player.getBoundingClientRect();
  const header = document.querySelector<HTMLElement>("header.fixed");
  const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
  if (!rect.height || (rect.top >= top && rect.bottom <= window.innerHeight)) return;
  window.scrollBy({
    top: rect.top - top,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}
