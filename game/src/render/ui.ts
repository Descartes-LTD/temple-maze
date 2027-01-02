/**
 * Shared vector glyphs, rasterised by Pixi for HUD icons, item slots, the
 * minimap and the hub. They never become player-interface DOM nodes.
 */

export const guardMask = "M2 1L8 6H16L22 1V17L12 23L2 17Z";
export const guardEyes = "M5 10L10 12V15L5 13ZM19 10L14 12V15L19 13Z";

const paths: Record<string, string> = {
  guard: `<path fill="currentColor" stroke="none" d="${guardMask}"/><path fill="#061316" stroke="none" d="${guardEyes}"/>`,
  coin: '<circle cx="12" cy="12" r="9"/><path d="m12 6 5 6-5 6-5-6z"/>',
  gem: '<path d="M2 9 7 4h10l5 5-10 12zM2 9h20M8 9l4 12 4-12-4-5z"/>',
  doll: '<circle cx="12" cy="6" r="3.2"/><path d="M5 10l7 2 7-2M12 12v4m-4 5 4-5 4 5"/>',
  hammer: '<path d="M11 11 3 19l2 2 8-8m-5-6 5-5 9 9-5 5zM11 4l9 9"/>',
  pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  move: '<path d="m5 15 7-7 7 7"/>',
  speed:
    '<path fill="currentColor" stroke="none" d="M13 1h8l-7 9h8L7 24l4-11H5z"/><path d="M4 5h4M2 9h3m-3 8h4"/>',
  phase:
    '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M3 22V10a9 9 0 0 1 18 0v12l-5-3-4 3-4-3zM7 9v5h3V9zm7 0v5h3V9z"/>',
  petrify:
    '<path fill="currentColor" stroke="none" d="m2 8 8-6 8 2-6 6zM2 10l9 2 2 10-11-4zm11 2 6-6 4 11-8 5z"/>',
  trap: '<path fill="currentColor" stroke="none" d="m1 4 6 7 2-6 3 7 3-7 2 6 6-7-4 13H5z"/><path stroke-width="3" d="M5 21h14"/>',
  lightFoot:
    '<g fill="currentColor" stroke="none"><g transform="rotate(-15 7 13)"><path d="M4 15C4 13 2 12 2 9c0-7 9-7 9 0 0 3-2 4-2 6zM4 17h5v2a2.5 2.5 0 1 1-5 0z"/></g><g transform="rotate(15 17 10)"><path d="M15 12c0-2-2-3-2-6 0-7 9-7 9 0 0 3-2 4-2 6zM15 14h5v2a2.5 2.5 0 1 1-5 0z"/></g></g>',
  smoke:
    '<path d="m12 9 3-5q2-2 4 1M19 2l1-1m1 5h2m-4 2 1 2"/><circle cx="10" cy="15" r="8" fill="currentColor" stroke="none"/><path stroke="#24304a" d="M5 15q0-3 3-4"/><path stroke-width="3" d="m11 6 5 3"/>',
  key: '<circle cx="8" cy="8" r="5"/><path d="m12 12 9 9m-6-6 3-3m0 6 3-3"/>',
  relic: '<path d="m12 2 9 9-9 11L3 11zM9 11l3 4 3-4-3-3z"/>',
};
export const icon = (name: string) =>
  `<svg data-icon="${name}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${paths[name]}</svg>`;
