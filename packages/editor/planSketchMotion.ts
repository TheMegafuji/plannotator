/**
 * A sketched diagram (planSketch.ts) draws itself stroke by stroke the first time it enters the screen: its svg waits
 * as `data-plan-sketch="pending"` (strokes hidden), turns `drawing` when a third of it is in view (with the short
 * pencil sound), and is remembered as drawn, so a re-render (a theme change, the popout) shows it whole. Under
 * `prefers-reduced-motion` nothing waits and nothing moves.
 */
import { playUiSound } from '@plannotator/ui/utils/uiSounds';
import { markSketchDrawn, SKETCH_FONT } from './planSketch';

const CSS = `
[data-plan-sketch] text, [data-plan-sketch] tspan, [data-plan-sketch] foreignObject, [data-plan-sketch] foreignObject * { font-family: ${SKETCH_FONT} !important; }
[data-plan-sketch] [data-sketch-node] text, [data-plan-sketch] [data-sketch-node] foreignObject * { fill: var(--foreground) !important; color: var(--foreground) !important; }
[data-plan-sketch] [data-sketch-edge-label] text, [data-plan-sketch] [data-sketch-edge-label] foreignObject * { fill: var(--muted-foreground) !important; color: var(--muted-foreground) !important; }
[data-plan-sketch] [data-sketch-edge-label] rect { fill: var(--background) !important; stroke: none !important; }
[data-plan-sketch] [data-sketch-edge-label] foreignObject *, [data-plan-sketch] .labelBkg { background: var(--background) !important; }
[data-plan-sketch] [data-ink] { stroke-dasharray: 1 1; stroke-dashoffset: 0; }
[data-plan-sketch="pending"] [data-ink] { stroke-dashoffset: 1; }
[data-plan-sketch="pending"] [data-paint], [data-plan-sketch="pending"] [data-sketch-label] { opacity: 0; }
[data-plan-sketch="drawing"] [data-ink] { stroke-dashoffset: 1; animation: pev-sketch-ink var(--d, .55s) cubic-bezier(.45, 0, .25, 1) var(--t, 0s) forwards; }
[data-plan-sketch="drawing"] [data-paint], [data-plan-sketch="drawing"] [data-sketch-label] { opacity: 0; animation: pev-sketch-in .35s ease-out var(--t, 0s) forwards; }
@keyframes pev-sketch-ink { to { stroke-dashoffset: 0; } }
@keyframes pev-sketch-in { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  [data-plan-sketch] [data-ink] { animation: none !important; stroke-dashoffset: 0 !important; }
  [data-plan-sketch] [data-paint], [data-plan-sketch] [data-sketch-label] { animation: none !important; opacity: 1 !important; }
}
`;

let installed = false;

/** The page's share of the hand-drawn look: its stylesheet and the watcher that starts each drawing. Once. */
export function installSketchMotion(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const style = document.createElement('style');
  style.setAttribute('data-plan-sketch-style', '');
  style.textContent = CSS;
  document.head.appendChild(style);
  if (typeof IntersectionObserver === 'undefined' || typeof MutationObserver === 'undefined') {
    // Nothing can tell when it is seen: show every drawing whole.
    style.textContent += '[data-plan-sketch="pending"] [data-ink]{stroke-dashoffset:0}[data-plan-sketch="pending"] [data-paint],[data-plan-sketch="pending"] [data-sketch-label]{opacity:1}';
    return;
  }
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const svg = entry.target;
        seen.unobserve(svg);
        if (svg.getAttribute('data-plan-sketch') !== 'pending') continue;
        svg.setAttribute('data-plan-sketch', 'drawing');
        const key = svg.getAttribute('data-sketch-key');
        if (key) markSketchDrawn(key);
        playUiSound('draw');
      }
    },
    { threshold: 0.35 },
  );
  const watch = (root: ParentNode) => {
    for (const svg of Array.from(root.querySelectorAll('svg[data-plan-sketch="pending"]'))) seen.observe(svg);
  };
  watch(document);
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof Element)) continue;
        if (node.matches('svg[data-plan-sketch="pending"]')) seen.observe(node);
        else watch(node);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}
