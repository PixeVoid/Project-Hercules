// Liquid glass refraction for Chromium.
// The same ideas as iyinchao/liquid-glass-studio (superellipse lens, edge refraction,
// chromatic dispersion), done on live DOM instead of a WebGL canvas:
//  1. paint a displacement map for the element's exact size and corner radius, where the
//     rim of the glass bends what is behind it like a convex lens;
//  2. feed it to an SVG filter that displaces R, G and B by slightly different amounts
//     (dispersion) and use it as `backdrop-filter`.
// Browsers without SVG backdrop-filter support keep the plain blur from index.css.
import { useEffect } from 'react';

const NS = 'http://www.w3.org/2000/svg';
export const canRefract = () => document.documentElement.classList.contains('lg-refract');

function defsRoot() {
  let svg = document.getElementById('lg-defs');
  if (!svg) {
    svg = document.createElementNS(NS, 'svg');
    svg.id = 'lg-defs';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;pointer-events:none';
    svg.appendChild(document.createElementNS(NS, 'defs'));
    document.body.appendChild(svg);
  }
  return svg.firstChild;
}

/** Displacement map: neutral grey (128) inside, bending vectors in the bezel at the rim. */
function buildMap(w, h, r, bezel) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const hx = w / 2;
  const hy = h / 2;
  const rr = Math.min(r, hx, hy);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hx;
      const py = y + 0.5 - hy;
      const qx = Math.abs(px) - (hx - rr);
      const qy = Math.abs(py) - (hy - rr);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const dist = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - rr; // <0 inside
      const depth = -dist; // distance in from the edge
      let dx = 0;
      let dy = 0;
      if (depth >= 0 && depth < bezel) {
        // outward normal
        let nx;
        let ny;
        if (qx > 0 && qy > 0) {
          const l = Math.hypot(qx, qy) || 1;
          nx = qx / l;
          ny = qy / l;
        } else if (qx > qy) {
          nx = 1;
          ny = 0;
        } else {
          nx = 0;
          ny = 1;
        }
        nx *= Math.sign(px) || 1;
        ny *= Math.sign(py) || 1;
        const t = 1 - depth / bezel; // 1 at the rim, 0 at the inner edge of the bezel
        const mag = 1 - Math.sqrt(1 - t * t * t * t) ** 1; // squircle-ish profile: strong right at the rim
        const k = Math.min(1, mag * 2.4 + t * 0.35);
        dx = -nx * k;
        dy = -ny * k;
      }
      const i = (y * w + x) * 4;
      img.data[i] = 128 + dx * 127;
      img.data[i + 1] = 128 + dy * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

function filterMarkup(id, w, h, url, scale) {
  const ch = (s, m) =>
    `<feDisplacementMap in="SourceGraphic" in2="map" scale="${s}" xChannelSelector="R" yChannelSelector="G" result="d${m}"/>` +
    `<feColorMatrix in="d${m}" type="matrix" values="${m === 'R' ? '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' : m === 'G' ? '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' : '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'}" result="c${m}"/>`;
  return (
    `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
    `<feImage href="${url}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
    ch(scale * 1.0, 'R') +
    ch(scale * 0.82, 'G') +
    ch(scale * 0.64, 'B') +
    `<feBlend in="cR" in2="cG" mode="screen" result="rg"/><feBlend in="rg" in2="cB" mode="screen"/>` +
    `</filter>`
  );
}

let uid = 0;

/**
 * Attach refracting glass to an element.
 * opts: { radius (px, match the CSS border radius), bezel (px), scale (displacement px), blur }
 */
export function useLiquidGlass(ref, { radius = 24, bezel = 30, scale = 90, blur = 1 } = {}, deps = []) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !canRefract()) return;
    const id = `lg${++uid}`;
    const defs = defsRoot();
    const holder = document.createElementNS(NS, 'g');
    holder.id = `${id}-g`;
    defs.appendChild(holder);
    let raf = 0;
    let last = '';
    const apply = () => {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (!w || !h || `${w}x${h}` === last) return;
      last = `${w}x${h}`;
      const url = buildMap(w, h, radius, Math.min(bezel, w / 2, h / 2));
      holder.innerHTML = filterMarkup(id, w, h, url, scale);
      const f = `url(#${id}) blur(${blur}px) saturate(1.8) brightness(1.04) contrast(1.06)`;
      el.style.webkitBackdropFilter = f;
      el.style.backdropFilter = f;
    };
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(apply);
    });
    ro.observe(el);
    apply();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      holder.remove();
      el.style.backdropFilter = '';
      el.style.webkitBackdropFilter = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, radius, bezel, scale, blur, ...deps]);
}
