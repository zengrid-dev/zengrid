/** Shared, decorative glyphs for the header filter and its active chips. */
export function filterIcon(kind: 'funnel' | 'remove'): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    kind === 'funnel' ? 'M2 2.5h12v1L9.5 8.6V12l-3 1.5V8.6L2 3.5z' : 'M4.5 4.5l7 7m0-7-7 7'
  );
  svg.append(path);
  return svg;
}
