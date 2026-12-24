// Type lightbox: the official 3D floor plan render of a flat type, full bleed, with pinch / wheel zoom and pan, swipe down
// (or Esc, or the close button) to dismiss, a flip toggle (renders are mirrored to some flats' layout) and a type switcher.
import { assetUrl } from '../net.js';
import { SALES_WHATSAPP_NUMBER, unitLink, copyText } from './plancard.js';

const MIN = 1, MAX = 6;
let el = null, st = null;

function build() {
  const root = document.createElement('div');
  root.className = 'fv-lightbox';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Apartment 3D plan');
  root.innerHTML = `
    <div class="fv-lb-bg"></div>
    <div class="fv-lb-stage"><div class="fv-lb-pan"><img class="fv-lb-img" alt="" draggable="false"><div class="fv-lb-err">The 3D plan image is not available yet.</div></div></div>
    <div class="fv-lb-top">
      <div class="fv-lb-title"><h3></h3><p></p></div>
      <div class="fv-lb-btns">
        <div class="fv-lb-grp">
          <button type="button" class="fv-btn fv-lb-b" data-a="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 12h12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
          <button type="button" class="fv-btn fv-lb-b" data-a="in" aria-label="Zoom in"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 12h12M12 6v12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
          <button type="button" class="fv-btn fv-lb-b" data-a="flip" aria-label="Flip the plan horizontally" title="Flip"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 4v16M8.5 7L4 17h4.5zM15.5 7L20 17h-4.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/></svg></button>
        </div>
        <button type="button" class="fv-btn fv-lb-b fv-lb-x" data-a="close" aria-label="Close"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
      </div>
    </div>
    <div class="fv-lb-bot"><div class="fv-lb-acts"><button type="button" class="fv-lb-act fv-lb-share"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4l4 4M5 13v5a2 2 0 002 2h10a2 2 0 002-2v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Share Unit</span></button><a class="fv-lb-act fv-lb-wa" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.2a8.8 8.8 0 00-7.5 13.4L3.4 20.6l4.1-1.1A8.8 8.8 0 1012 3.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 8.2c.3-.1.6 0 .8.4l.7 1.5c.1.3.1.5-.1.7l-.5.6c.6 1.2 1.6 2.1 2.8 2.7l.6-.6c.2-.2.5-.2.7-.1l1.5.7c.4.2.5.5.4.8-.3.9-1.2 1.4-2.1 1.2-2.6-.5-4.9-2.7-5.6-5.3-.2-.9.2-1.9.8-2.6z" fill="currentColor"/></svg><span>Inquire on WhatsApp</span></a></div><div class="fv-lb-seg" role="tablist" aria-label="Apartment type"></div><div class="fv-lb-hint"></div></div>`;
  document.body.appendChild(root);
  return root;
}

export function openLightbox(sel, map) {
  if (!el) { el = build(); wire(); }
  const tm = map.towers[sel.id];
  st = { map, tm, id: sel.id, type: sel.type, flat: sel.flat, floor: sel.floor, s: 1, x: 0, y: 0, w0: 0, h0: 0, flip: !!(sel.flat && sel.flat.mirror), urls: [], prevFocus: document.activeElement };
  const seg = el.querySelector('.fv-lb-seg');
  seg.innerHTML = Object.keys(tm.types).sort().map((t) => '<button type="button" role="tab" data-t="' + t + '">Type ' + t + '</button>').join('');
  seg.dataset.n = Object.keys(tm.types).length;
  seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st.type = b.dataset.t; st.flat = null; st.flip = false; show(); }));
  document.body.classList.add('fv-lb-open');
  el.classList.add('on');
  show();
  el.querySelector('.fv-lb-x').focus({ preventScroll: true });
}

// <name>.webp is tried first; when that is missing or not an image (404, SPA fallback), <name>.webp.b64 (the same bytes as
// plain base64 text, committed instead of the binary) is fetched, decoded to a Blob and used through an object URL.
function probe(url) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = url; });
}
async function resolveImage(key, thumb) {
  const rel = 'models/seven/types/' + key + (thumb ? '-thumb' : '') + '.webp';
  const url = assetUrl(rel);
  if (await probe(url)) return { url, obj: false };
  const res = await fetch(assetUrl(rel + '.b64'));
  if (!res.ok) throw new Error(rel + ' (' + res.status + ')');
  const bin = atob((await res.text()).trim());
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return { url: URL.createObjectURL(new Blob([u8], { type: 'image/webp' })), obj: true };
}
function revokeAll() {
  if (!st || !st.urls) return;
  for (const u of st.urls) URL.revokeObjectURL(u);
  st.urls = [];
}

// Unit-level share link + WhatsApp inquiry for whatever the lightbox currently shows (a specific flat, or a type).
function syncUnitActions() {
  const { tm, type, flat, floor } = st;
  const ty = tm.types[type];
  const unit = flat ? String(floor * 100 + flat.no).padStart(4, '0') : null;
  const link = unit ? unitLink({ tower: tm.name, floor, unit }) : unitLink({ tower: tm.name, floor, type });
  const text = unit
    ? "Hi, I'm interested in " + tm.name + ' ' + unit + ' (Floor ' + floor + ', Type ' + type + ' \u00b7 ' + ty.beds + " Bed) at The Seven. Here's the unit link: " + link
    : "Hi, I'm interested in " + tm.name + ' \u2014 Floor ' + floor + ', Type ' + type + ' (' + ty.beds + " Bed) at The Seven. Here's the link: " + link;
  st.link = link;
  el.querySelector('.fv-lb-wa').href = 'https://wa.me/' + SALES_WHATSAPP_NUMBER + '?text=' + encodeURIComponent(text);
  el.querySelector('.fv-lb-share span').textContent = unit ? 'Share Unit' : 'Share Type';
}

function show() {
  const { tm, type } = st;
  syncUnitActions();
  const ty = tm.types[type];
  const im = el.querySelector('.fv-lb-img');
  const pan = el.querySelector('.fv-lb-pan');
  el.classList.remove('err');
  el.querySelector('h3').textContent = tm.name + ' \u00b7 ' + ty.title + ' \u00b7 Type ' + type;
  const n = tm.flats.filter((q) => q.type === type);
  el.querySelector('p').textContent = st.flat
    ? 'Apartment ' + String(st.floor * 100 + st.flat.no).padStart(4, '0') + ' \u00b7 ' + ty.beds + ' bedrooms'
    : n.length + ' apartment' + (n.length === 1 ? '' : 's') + ' on every floor \u00b7 ' + ty.beds + ' bedrooms';
  el.querySelectorAll('.fv-lb-seg button').forEach((b) => { const on = b.dataset.t === type; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  const seg = el.querySelector('.fv-lb-seg');
  const idx = Object.keys(tm.types).sort().indexOf(type);
  seg.style.setProperty('--i', idx);
  el.querySelector('.fv-lb-hint').textContent = 'Scroll or pinch to zoom \u00b7 drag to move \u00b7 Esc to close';
  st.seq = (st.seq || 0) + 1;
  st.fullShown = false;
  const mySeq = st.seq;
  pan.classList.add('loading');
  revokeAll();
  im.classList.toggle('flip', st.flip);
  im.classList.add('blur');
  im.onload = () => { if (mySeq === st.seq) fit(); };
  im.onerror = () => {};
  const keep = (r) => { if (r.obj) { if (mySeq !== st.seq) URL.revokeObjectURL(r.url); else st.urls.push(r.url); } return mySeq === st.seq; };
  // thumb first (blurred), then the full image
  const thumbP = resolveImage(ty.key, true).then((r) => { if (keep(r) && !st.fullShown) im.src = r.url; }).catch(() => {});
  resolveImage(ty.key, false).then((r) => {
    if (!keep(r)) return;
    const full = new Image();
    full.onload = () => { if (mySeq !== st.seq) return; st.fullShown = true; im.src = r.url; im.classList.remove('blur'); pan.classList.remove('loading'); fit(); };
    full.onerror = () => { if (mySeq !== st.seq) return; el.classList.add('err'); pan.classList.remove('loading'); };
    full.src = r.url;
  }).catch(() => { if (mySeq !== st.seq) return; thumbP.then(() => { if (mySeq === st.seq && !st.fullShown) { el.classList.add('err'); pan.classList.remove('loading'); } }); });
}

function stageSize() { const r = el.querySelector('.fv-lb-stage').getBoundingClientRect(); return [r.width, r.height]; }

function fit() {
  const im = el.querySelector('.fv-lb-img');
  const [W, H] = stageSize();
  const ar = (im.naturalWidth || 16) / (im.naturalHeight || 9);
  const top = 84, bot = 150;
  const aw = W - 24, ah = H - top - bot;
  let w = aw, h = w / ar;
  if (h > ah) { h = ah; w = h * ar; }
  st.w0 = w; st.h0 = h;
  im.style.width = w + 'px'; im.style.height = h + 'px';
  st.s = 1; st.x = (W - w) / 2; st.y = top + (ah - h) / 2;
  apply(false);
}

function clamp() {
  const [W, H] = stageSize();
  const cw = st.w0 * st.s, ch = st.h0 * st.s;
  const top = 84, bot = 150;
  if (cw <= W) st.x = (W - cw) / 2; else st.x = Math.min(0, Math.max(W - cw, st.x));
  if (ch <= H - top - bot + 0.5) st.y = top + (H - top - bot - ch) / 2; else st.y = Math.min(top / 2, Math.max(H - ch - bot / 2, st.y));
}
function apply(anim) {
  clamp();
  const pan = el.querySelector('.fv-lb-pan');
  pan.classList.toggle('anim', !!anim);
  pan.style.transform = 'translate3d(' + st.x.toFixed(1) + 'px,' + st.y.toFixed(1) + 'px,0) scale(' + st.s.toFixed(4) + ')';
  el.classList.toggle('zoomed', st.s > 1.01);
}
function zoomAt(px, py, k, anim) {
  const s2 = Math.min(MAX, Math.max(MIN, st.s * k));
  const r = s2 / st.s;
  st.x = px - (px - st.x) * r; st.y = py - (py - st.y) * r; st.s = s2;
  apply(anim);
}

export function closeLightbox() {
  if (!el || !el.classList.contains('on')) return;
  el.classList.remove('on');
  el.style.removeProperty('--dy');
  document.body.classList.remove('fv-lb-open');
  st.seq = (st.seq || 0) + 1;
  revokeAll();
  if (st.prevFocus && st.prevFocus.focus) { try { st.prevFocus.focus({ preventScroll: true }); } catch { /* element gone */ } }
}

function wire() {
  const stage = el.querySelector('.fv-lb-stage');
  el.querySelectorAll('.fv-lb-b').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.a;
    const [W, H] = stageSize();
    if (a === 'close') closeLightbox();
    else if (a === 'in') zoomAt(W / 2, H / 2, 1.5, true);
    else if (a === 'out') zoomAt(W / 2, H / 2, 1 / 1.5, true);
    else if (a === 'flip') { st.flip = !st.flip; el.querySelector('.fv-lb-img').classList.toggle('flip', st.flip); }
  }));
  el.querySelector('.fv-lb-bg').addEventListener('click', closeLightbox);
  let shareTimer = 0;
  const shareBtn = el.querySelector('.fv-lb-share');
  shareBtn.addEventListener('click', async () => {
    if (!st || !st.link) return;
    const ok = await copyText(st.link);
    const label = shareBtn.querySelector('span');
    label.textContent = ok ? 'Link copied' : 'Copy failed';
    shareBtn.classList.toggle('done', ok);
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => { label.textContent = st && !st.flat ? 'Share Type' : 'Share Unit'; shareBtn.classList.remove('done'); }, 1800);
  });
  stage.addEventListener('click', (e) => { if (e.target === stage) closeLightbox(); });
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016));
    zoomAt(e.clientX - r.left, e.clientY - r.top, k, false);
  }, { passive: false });
  stage.addEventListener('dblclick', (e) => {
    const r = stage.getBoundingClientRect();
    if (st.s > 1.05) { st.s = 1; apply(true); fit(); } else zoomAt(e.clientX - r.left, e.clientY - r.top, 2.6, true);
  });
  // pointers: drag pans when zoomed, two fingers pinch, a vertical swipe at 1x dismisses
  const ptrs = new Map();
  let pinch = null, swipe = null, last = null, lastTap = 0;
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      swipe = null;
    } else if (ptrs.size === 1) {
      last = { x: e.clientX, y: e.clientY };
      swipe = e.pointerType === 'touch' && st.s <= 1.01 ? { y0: e.clientY, dy: 0 } : null;
      const now = performance.now();
      if (e.pointerType === 'touch' && now - lastTap < 300) { const r = stage.getBoundingClientRect(); if (st.s > 1.05) { fit(); } else zoomAt(e.clientX - r.left, e.clientY - r.top, 2.6, true); lastTap = 0; } else lastTap = now;
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = stage.getBoundingClientRect();
    if (ptrs.size === 2 && pinch) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      st.x += cx - pinch.cx; st.y += cy - pinch.cy;
      zoomAt(cx - r.left, cy - r.top, d / pinch.d, false);
      pinch = { d, cx, cy };
    } else if (ptrs.size === 1 && last) {
      if (swipe) {
        swipe.dy = e.clientY - swipe.y0;
        if (Math.abs(swipe.dy) > 6) el.style.setProperty('--dy', swipe.dy + 'px');
      } else if (st.s > 1.01) {
        st.x += e.clientX - last.x; st.y += e.clientY - last.y; apply(false);
      }
      last = { x: e.clientX, y: e.clientY };
    }
  });
  const end = (e) => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0) {
      if (swipe && Math.abs(swipe.dy) > 110) closeLightbox();
      else el.style.removeProperty('--dy');
      swipe = null; last = null;
    }
  };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  window.addEventListener('keydown', (e) => {
    if (!el.classList.contains('on')) return;
    const [W, H] = stageSize();
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLightbox(); }
    else if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 1.4, true);
    else if (e.key === '-' || e.key === '_') zoomAt(W / 2, H / 2, 1 / 1.4, true);
    else if (e.key === '0') fit();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const ks = Object.keys(st.tm.types).sort(); const i = ks.indexOf(st.type) + (e.key === 'ArrowRight' ? 1 : -1);
      if (i >= 0 && i < ks.length) { st.type = ks[i]; st.flat = null; st.flip = false; show(); }
    }
  }, true);
  window.addEventListener('resize', () => { if (el.classList.contains('on')) fit(); });
}
