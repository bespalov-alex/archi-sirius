import {svg} from './notation.js';

const paths = {
  'line-default':'M8 4 4 8l4 4M4 8h10a6 6 0 0 1 0 12H9',
  'line-solid':'M2 12h20',
  'line-dashed':'M2 12h4m4 0h4m4 0h4',
  'line-dotted':'M2 12h.1m4.9 0h.1m4.9 0h.1m4.9 0h.1m4.9 0h.1',
  horizontal:'M3 16V7h7v9m-7-4h7m3 0h8m-3-3 3 3-3 3',
  track:'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  add:'M12 5v14M5 12h14', close:'m6 6 12 12M18 6 6 18', collapse:'m6 15 6-6 6 6', expand:'m6 9 6 6 6-6',
  undo:'m8 4-5 5 5 5M4 9h9a6 6 0 0 1 0 12', redo:'m16 4 5 5-5 5m4-5h-9a6 6 0 0 0 0 12',
  group:'M3 3h18v18H3zM6 7h6v5H6zm6 5h6v5h-6z',
  fit:'M2 2h20v20H2z M5 12h14 M8 9l-3 3 3 3 M16 9l3 3-3 3 M12 5v14 M9 8l3-3 3 3 M9 16l3 3 3-3',
  note:'M4 3h11l5 5v13H4zM15 3v6h5', 'fit-width':'M2 4v16m20-16v16M4 12h16M8 8l-4 4 4 4m8-8 4 4-4 4',
  arrange:'M3 3v18M7 5h13v3H7zm0 6h8v3H7zm0 6h11v3H7z', connect:'M3 16h5v5H3zm13-13h5v5h-5zM6 16v-4h12V8',
  copy:'M8 8h12v13H8zM4 16V3h12', paste:'M8 5H5v16h14V5h-3M9 3h6v4H9z',
  detach:'M11 5H4v15h15v-7M12 12l8-8m-6 0h6v6', remove:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  appearance:'M3 5h5m4 0h9M8 3v4M3 12h11m4 0h3m-7-2v4M3 19h3m4 0h11M6 17v4',
  left:'M3 5h18M3 10h12M3 15h16M3 20h11', center:'M3 5h18M6 10h12M4 15h16M7 20h10',
  right:'M3 5h18M9 10h12M5 15h16M10 20h11', top:'M3 4h18M12 20V8m-4 4 4-4 4 4',
  middle:'M3 12h18M12 2v7m-3-3 3 3 3-3m-3 16v-7m-3 3 3-3 3 3', bottom:'M3 20h18M12 4v12m-4-4 4 4 4-4',
  bold:'M7 4h6a4 4 0 0 1 0 8H7zm0 8h7a4 4 0 0 1 0 8H7z', italic:'M10 4h9m-4 0-6 16m-5 0h10',
  underline:'M6 4v7a6 6 0 0 0 12 0V4M4 21h16', strike:'M17 6c-2-3-10-3-10 2 0 2 2 3 5 4m3 2c6 5-3 9-8 4M3 12h18'
};
export function iconControl(control, icon, label) {
  control.title = label;
  control.setAttribute('aria-label', label);
  control.classList.add('icon-control');
  const glyph = icon === 'vertical'
    ? svg('path', {d: paths.horizontal, transform: 'rotate(-90 12 12)'})
    : svg('path', {d: paths[icon]});
  control.replaceChildren(svg('svg', {viewBox:'0 0 24 24', 'aria-hidden':'true', fill:'none', stroke:'currentColor',
    'stroke-width':1.8, 'stroke-linecap':'round', 'stroke-linejoin':'round'},glyph));
  return control;
}
