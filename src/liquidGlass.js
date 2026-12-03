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

/** Two images for one size: a displacement map (neutral grey inside, lens vectors at the rim)
 *  and a specular layer (bright arcs on the top-left / bottom-right rim, white with alpha). */
function buildMaps(w, h, r, bezel) {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    return { c, ctx, img: ctx.createImageData(w, h) };
  };
  const D = mk();
  const S = mk();
  const hx = w / 2;
  const hy = h / 2;
  const rr = Math.min(r, hx, hy);
  const LX = -0.62;
  const LY = -0.78;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hx;
      const py = y + 0.5 - hy;
      const qx = Math.abs(px) - (hx - rr);
      const qy = Math.abs(py) - (hy - rr);
      const dist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr; // <0 inside
      const depth = -dist;
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const l = Math.hypot(qx, qy) || 1;
        nx = qx / l;
        ny = qy / l;
      } else if (qx > qy) nx = 1;
      else ny = 1;
      nx *= Math.sign(px) || 1;
      ny *= Math.sign(py) || 1;
      let dx = 0;
      let dy = 0;
      if (depth >= 0 && depth < bezel) {
        const t = 1 - depth / bezel;
        const mag = 1 - Math.sqrt(1 - t * t * t * t);
        const k = Math.min(1, mag * 3 + t * 0.5);
        dx = -nx * k;
        dy = -ny * k;
      }
      const i = (y * w + x) * 4;
      D.img.data[i] = 128 + dx * 127;
      D.img.data[i + 1] = 128 + dy * 127;
      D.img.data[i + 2] = 128;
      D.img.data[i + 3] = 255;
      // specular: bright rim facing the light, a darker refracted edge on the far side, soft inner glow
      let wa = 0;
      let da = 0;
      if (depth >= 0) {
        const facing = nx * LX + ny * LY;
        const rim = Math.exp(-depth / 1.6) * 0.95 + Math.exp(-depth / 9) * 0.22;
        wa = Math.min(1, rim * (Math.max(0, facing) ** 1.4 + 0.5 * Math.max(0, -facing) ** 1.4 + 0.1));
        da = Math.min(0.5, Math.exp(-depth / 2.4) * 0.5 * Math.max(0, -facing) ** 1.2);
      }
      const white = wa >= da;
      S.img.data[i] = white ? 255 : 70;
      S.img.data[i + 1] = white ? 255 : 45;
      S.img.data[i + 2] = white ? 255 : 25;
      S.img.data[i + 3] = Math.round((white ? wa : da) * 255);
    }
  }
  D.ctx.putImageData(D.img, 0, 0);
  S.ctx.putImageData(S.img, 0, 0);
  return { map: D.c.toDataURL(), spec: S.c.toDataURL() };
}

function filterMarkup(id, w, h, maps, scale) {
  const ch = (s, m) =>
    `<feDisplacementMap in="SourceGraphic" in2="map" scale="${s}" xChannelSelector="R" yChannelSelector="G" result="d${m}"/>` +
    `<feColorMatrix in="d${m}" type="matrix" values="${m === 'R' ? '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' : m === 'G' ? '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' : '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'}" result="c${m}"/>`;
  return (
    `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
    `<feImage href="${maps.map}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
    ch(scale * 1.0, 'R') +
    ch(scale * 0.82, 'G') +
    ch(scale * 0.64, 'B') +
    `<feBlend in="cR" in2="cG" mode="screen" result="rg"/><feBlend in="rg" in2="cB" mode="screen" result="rgb"/>` +
    `<feImage href="${maps.spec}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="spec"/>` +
    `<feBlend in="spec" in2="rgb" mode="normal"/>` +
    `</filter>`
  );
}

// ---- shared filters (same size + radius = same filter) ----
const cache = new Map(); // key -> { id, refs, node }
let uid = 0;

function acquire(w, h, radius, bezel, scale) {
  const key = `${w}x${h}r${radius}b${bezel}s${scale}`;
  let hit = cache.get(key);
  if (!hit) {
    const id = `lg${++uid}`;
    const node = document.createElementNS(NS, 'g');
    node.innerHTML = filterMarkup(id, w, h, buildMaps(w, h, radius, bezel), scale);
    defsRoot().appendChild(node);
    hit = { id, refs: 0, node, key };
    cache.set(key, hit);
  }
  hit.refs++;
  return hit;
}
function release(hit) {
  if (!hit || --hit.refs > 0) return;
  hit.node.remove();
  cache.delete(hit.key);
}

/**
 * Attach refracting glass to one element. Returns a detach function.
 * opts: { bezel (px), scale (displacement px), blur }. The corner radius is read from CSS.
 */
export function attachGlass(el, { bezel = 30, scale = 90, blur = 1 } = {}) {
  if (!canRefract()) return () => {};
  let hit = null;
  let raf = 0;
  const apply = () => {
    const w = Math.round(el.offsetWidth);
    const h = Math.round(el.offsetHeight);
    if (!w || !h || w > 1400 || h > 1400) return;
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    const next = acquire(w, h, Math.round(r), Math.round(Math.min(bezel, w / 2, h / 2)), scale);
    release(hit);
    hit = next;
    const f = `url(#${hit.id}) blur(${blur}px) saturate(1.5) brightness(1.03) contrast(1.06)`;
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
    release(hit);
    el.style.backdropFilter = '';
    el.style.webkitBackdropFilter = '';
  };
}

/** Hook form for one element. */
export function useLiquidGlass(ref, opts = {}, deps = []) {
  useEffect(() => {
    if (!ref.current || opts.disabled) return;
    return attachGlass(ref.current, opts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, opts.bezel, opts.scale, opts.blur, opts.disabled, ...deps]);
}

/** Auto-attach glass to every element matching a selector, now and as the DOM changes. */
export function autoGlass(rules) {
  if (!canRefract()) return () => {};
  const attached = new Map(); // el -> detach
  const scan = () => {
    for (const [sel, opts] of rules) {
      document.querySelectorAll(sel).forEach((el) => {
        if (!attached.has(el)) attached.set(el, attachGlass(el, opts));
      });
    }
    for (const [el, off] of attached) {
      if (!el.isConnected) {
        off();
        attached.delete(el);
      }
    }
  };
  let t = 0;
  const mo = new MutationObserver(() => {
    clearTimeout(t);
    t = setTimeout(scan, 60);
  });
  mo.observe(document.body, { childList: true, subtree: true });
  scan();
  return () => {
    mo.disconnect();
    attached.forEach((off) => off());
  };
}
