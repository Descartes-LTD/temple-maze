import type { Temple } from "../../data/levels/balance";

// Original silhouettes, drawn on a common 160 × 100 field.
function tower(x: number, y: number, k: number) {
  return `<g transform="translate(${x} ${y}) scale(${k})">
    <path fill="#caa56e" stroke="#ffdf9d" d="M-20 0V-22H-15L-19-29H-13V-38L-16-45H-10Q-12-60 0-76Q12-60 10-45H16L13-38V-29H19L15-22H20V0Z"/>
    <path fill="#244441" d="M0-75L8-45H0V-38H12V-29H0V-22H18V0H-8V-12Q0-26 8-12V0H0Z"/>
    <path stroke="#79664b" stroke-width="3" d="M-18-24H18M-13-41H13M-8-51H8"/></g>`;
}
const scenes: Record<Temple, string> = {
  qin: `<circle cx="80" cy="44" r="41" fill="#e89552"/><circle cx="80" cy="44" r="37" fill="#ffd188"/>
    <path fill="#674339" d="M3 68L22 41 37 58 54 50H109L126 38 142 56 154 46 160 84H0Z"/>
    <path fill="#1a3135" d="M0 76L17 59 47 68H115L140 58 160 74V90H0Z"/>
    <path fill="#bb4533" d="M46 33H114V54H46ZM26 58H134V82H26Z"/>
    <path fill="#401818" d="M44 38H116V45H44ZM26 59H134V66H26ZM70 82V72Q80 60 90 72V82Z"/>
    <path fill="#19262d" stroke="#f3b765" stroke-width="1.5" d="M66 17H94Q108 33 133 27L118 38H42L27 27Q52 33 66 17ZM46 44H114Q136 54 153 49L137 60H23L7 49Q24 54 46 44Z"/>
    <path fill="none" stroke="#ffdf97" stroke-width="2" d="M62 12L66 17H94L98 12M80 17V10M37 61V81M58 61V81M102 61V81M123 61V81M69 41H91M68 58H92"/>
    <path fill="#bb8350" d="M21 81H139L146 89H14Z"/><path fill="#f9d69e" d="M70 81H90L99 90H61Z"/>
    <path stroke="#fbc470" d="M7 91H153M26 96H134"/>
    <g fill="#ffd889"><circle cx="29" cy="66" r="3"/><circle cx="131" cy="66" r="3"/></g>
`,
  inca: `<circle cx="80" cy="33" r="28" fill="#ffbe52" stroke="#ffdf94" stroke-width="4"/>
  <circle cx="80" cy="33" r="38" fill="none" stroke="#ffd37d" stroke-width="7" stroke-dasharray="2 6"/>
  <path fill="#4c8b84" d="M0 74L26 29 57 60 121 28 160 69V86H0Z"/><path fill="#a8d4c3" d="M14 50L26 29 43 46 28 41 24 47 22 42Z"/>
  <path fill="#305148" d="M0 47L39 71H105L144 41 160 58V90H0Z"/>
  <path fill="#92623d" stroke="#ffcb64" stroke-width="2" d="M8 89V78H24V66H37V54H50V42H63V25H97V42H110V54H123V66H136V78H152V89Z"/>
  <path fill="#322e20" d="M74 42V31H86V42Z"/><path fill="#ffdf91" d="M60 89L75 42H85L100 89Z"/>
  <path stroke="#ffd072" stroke-width="3" d="M57 24H103M50 42H110M37 54H123M24 66H136M9 78H151"/>
  <path stroke="#985539" stroke-width="2" d="M69 84H91M71 77H89M73 70H87M75 63H85M76 56H84"/>`,
  egypt: `<circle cx="100" cy="40" r="36" fill="#f09c50"/><circle cx="100" cy="40" r="29" fill="#ffda86"/>
  <path fill="#bf693d" d="M1 76L46 16 89 76 118 40 157 79Z"/><path fill="#ffe4aa" d="M1 76L46 16 37 76ZM85 78L118 40 112 78Z"/>
  <path fill="#6b3b39" d="M0 80Q64 44 160 76V90H0Z"/>
  <path fill="#d99850" stroke="#ffce84" d="M26 89L33 44H66L69 89ZM91 89L94 44H127L134 89Z"/>
  <path stroke="#163458" stroke-width="5" d="M30 47H130M33 55H68M92 55H127M39 61L37 83M121 61L123 83"/>
  <path fill="#112945" stroke="#ffcc72" stroke-width="2" d="M70 89V61H90V89M45 62L80 53 115 62 80 70Z"/>
  <circle cx="80" cy="60" r="7" fill="#fb8049" stroke="#ffe59c"/>`,
  angkor: `<circle cx="80" cy="49" r="42" fill="#ec9075"/><circle cx="80" cy="49" r="36" fill="#ffcf95"/>
  <path fill="#377665" d="M0 90V32L11 45 17 29 24 50 30 35 40 57 110 66 139 27 144 47 152 35 160 51V90Z"/>
  ${tower(29, 80, 0.58)}${tower(55, 81, 0.8)}${tower(131, 80, 0.58)}${tower(105, 81, 0.8)}${tower(80, 82, 1)}
  <path fill="#183239" d="M0 90L23 71 31 77 46 70 69 81H91L117 69 123 77 145 65 160 90Z"/>
  <path fill="#ffcc82" d="M66 89L72 81H88L94 89Z"/>`,
  atlantis: `<circle cx="80" cy="47" r="42" fill="#14759c" stroke="#39c4c8"/>
  <path fill="#71ffe7" opacity=".25" d="M66 8L19 83H40L77 5ZM99 11L53 85H88L106 15Z"/>
  <path fill="#225078" stroke="#83ece0" stroke-width="2" d="M20 89V53H37V89M123 89V53H140V89M45 89V55Q45 33 80 16Q115 33 115 55V89H99V59Q99 45 80 36Q61 45 61 59V89Z"/>
  <path fill="#ff9578" d="M80 13L89 27 80 40 71 27ZM0 89V60L9 71 14 56 15 79 28 69 24 89ZM127 89L120 64 131 74 138 55 138 76 156 65 146 89Z"/>
  <path fill="#a0fff2" d="M80 51L91 67 80 82 69 67Z"/><path stroke="#8fe8e3" stroke-width="4" d="M15 52H41M119 52H145M37 57H67M93 57H123"/>
  <g fill="none" stroke="#82f1f5"><circle cx="36" cy="36" r="5"/><circle cx="30" cy="21" r="2"/><circle cx="127" cy="27" r="4"/></g>`,
};
export function monument(id: Temple) {
  return `<svg class="landmark" viewBox="0 0 160 100" aria-hidden="true">${scenes[id]}${id === "qin" ? "" : '<path d="M5 91H155M28 96H132" stroke="currentColor"/>'}</svg>`;
}
