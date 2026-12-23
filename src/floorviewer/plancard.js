// Floor plan card: a frosted-glass sheet (right side on desktop, bottom sheet on mobile) with the typical floor plan of
// the pinned tower, flats coloured by type, a type legend and a floor stepper. Built lazily on the first pin.
import { fetchJson } from '../net.js';
import { buildPlan } from './planSvg.js';

const plural = (n) => (n === 1 ? '' : 's');
const flatNo = (floor, no) => String(floor * 100 + no).padStart(4, '0');

// Sales contact for the WhatsApp inquiry. Leave empty to let the visitor pick the chat; set e.g. '923001234567' (country code, no +).
export const SALES_WHATSAPP_NUMBER = '';

export function createPlanCard({ map, onClose, floorLabel, step, openType, onView, getMode = () => 'day' }) {
  const root = document.createElement('aside');
  root.className = 'fv-card';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Floor plan');
  root.innerHTML = `
    <div class="fv-grab" aria-hidden="true"><span></span></div>
    <header class="fv-head">
      <div class="fv-title">
        <div class="fv-eyebrow"></div>
        <h2 class="fv-h"></h2>
        <div class="fv-sub"></div>
      </div>
      <div class="fv-ctrl">
        <div class="fv-step" role="group" aria-label="Change floor">
          <button type="button" class="fv-btn" data-d="1" aria-label="Floor above"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 14.5l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <button type="button" class="fv-btn" data-d="-1" aria-label="Floor below"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 9.5l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </div>
        <button type="button" class="fv-btn fv-x" aria-label="Close floor plan"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
      </div>
    </header>
    <div class="fv-body">
      <div class="fv-planwrap"><div class="fv-plan"></div><div class="fv-tip" role="status"></div><div class="fv-skel"></div></div>
      <div class="fv-legend-h"></div>
      <div class="fv-legend" role="list"></div>
      <p class="fv-note"></p>
    </div>
    <footer class="fv-actions">
      <button type="button" class="fv-act fv-act-view"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span>View From This Floor</span></button>
      <div class="fv-act-row">
        <button type="button" class="fv-act fv-act-share"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4l4 4M5 13v5a2 2 0 002 2h10a2 2 0 002-2v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Share Floor</span></button>
        <a class="fv-act fv-act-wa" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.2a8.8 8.8 0 00-7.5 13.4L3.4 20.6l4.1-1.1A8.8 8.8 0 1012 3.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 8.2c.3-.1.6 0 .8.4l.7 1.5c.1.3.1.5-.1.7l-.5.6c.6 1.2 1.6 2.1 2.8 2.7l.6-.6c.2-.2.5-.2.7-.1l1.5.7c.4.2.5.5.4.8-.3.9-1.2 1.4-2.1 1.2-2.6-.5-4.9-2.7-5.6-5.3-.2-.9.2-1.9.8-2.6z" fill="currentColor"/></svg><span>Inquire on WhatsApp</span></a>
      </div>
    </footer>`;
  document.body.appendChild(root);
  const $ = (q) => root.querySelector(q);
  const els = { eyebrow: $('.fv-eyebrow'), h: $('.fv-h'), sub: $('.fv-sub'), plan: $('.fv-plan'), tip: $('.fv-tip'), skel: $('.fv-skel'), legend: $('.fv-legend'), legendH: $('.fv-legend-h'), note: $('.fv-note'), wrap: $('.fv-planwrap') };
  const cache = new Map();   // 'T3:typ' -> built plan
  let cur = null, token = 0, shown = false;

  async function plan(id, kind) {
    const key = id + ':' + kind;
    if (!cache.has(key)) {
      const data = await fetchJson('models/seven/interior/' + id + '.json', { priority: 1 });
      cache.set(key, buildPlan(data, map.towers[id], kind));
    }
    return cache.get(key);
  }

  function typeName(tm, t) { const ty = tm.types[t]; return 'Type ' + t + ' \u00b7 ' + ty.beds + ' Bed'; }

  function highlightType(t) {
    els.plan.querySelectorAll('.flat').forEach((p) => p.classList.toggle('dim', !!t && p.dataset.t !== t));
    els.plan.querySelectorAll('.flat').forEach((p) => p.classList.toggle('sel', !!t && p.dataset.t === t));
    els.legend.querySelectorAll('.fv-chipbtn').forEach((b) => b.classList.toggle('on', !!t && b.dataset.t === t));
  }

  function showTip(flat, floor, tm, ev) {
    const fl = tm.flats.find((q) => q.no === +flat.dataset.no);
    const ty = tm.types[fl.type];
    els.tip.innerHTML = '<b>' + tm.name + ' ' + flatNo(floor, fl.no) + '</b><span>' + typeName(tm, fl.type) + '</span><em>View in 3D</em>';
    const r = els.wrap.getBoundingClientRect();
    let x = ev.clientX - r.left, y = ev.clientY - r.top;
    els.tip.style.transform = 'translate3d(' + Math.round(Math.min(Math.max(x, 70), r.width - 70)) + 'px,' + Math.round(Math.max(y - 14, 40)) + 'px,0) translate(-50%,-100%)';
    els.tip.classList.add('on');
  }

  async function render(sel) {
    const my = ++token;
    const tm = map.towers[sel.id];
    const conn = sel.n === tm.connect;
    els.eyebrow.textContent = tm.name;
    els.h.textContent = floorLabel(sel.n);
    root.classList.toggle('conn', conn);
    root.classList.add('loading');
    let built;
    try { built = await plan(sel.id, conn ? 'conn' : 'typ'); } catch (e) { console.warn('floor plan', e); els.sub.textContent = 'Plan unavailable'; return; }
    if (my !== token) return;
    root.classList.remove('loading');
    const nflats = tm.flats.length;
    els.sub.textContent = conn ? 'Sky-bridge level \u00b7 shared amenities' : 'Typical floor \u00b7 ' + nflats + ' apartments';
    els.plan.innerHTML = built.svg.replace(/\{N(\d+)\}/g, (m, no) => flatNo(sel.n, +no));
    els.tip.classList.remove('on');
    if (conn) {
      els.legendH.textContent = '';
      els.legend.innerHTML = '';
      els.note.textContent = 'The Connect links all seven towers at this level. There are no apartments on this floor.';
    } else {
      els.legendH.textContent = 'Apartment types';
      els.legend.innerHTML = Object.keys(tm.types).sort().map((t) => {
        const ty = tm.types[t];
        return '<button type="button" role="listitem" class="fv-chipbtn" data-t="' + t + '"><i data-t="' + t + '"></i><span class="n">Type ' + t + ' \u00b7 ' + ty.beds + ' Bed</span><span class="c">' + ty.count + '</span></button>';
      }).join('');
      els.note.textContent = 'Tap an apartment or a type to see its 3D plan.';
      els.legend.querySelectorAll('.fv-chipbtn').forEach((b) => {
        b.addEventListener('mouseenter', () => highlightType(b.dataset.t));
        b.addEventListener('mouseleave', () => highlightType(null));
        b.addEventListener('focus', () => highlightType(b.dataset.t));
        b.addEventListener('blur', () => highlightType(null));
        b.addEventListener('click', () => openType({ id: sel.id, type: b.dataset.t, flat: null, floor: sel.n }));
      });
      els.plan.querySelectorAll('.flat').forEach((p) => {
        const no = +p.dataset.no;
        p.addEventListener('pointerenter', (ev) => { p.parentNode.appendChild(p); p.classList.add('hot'); els.plan.querySelectorAll('.num[data-no="' + no + '"],.tag[data-no="' + no + '"]').forEach((t) => t.classList.add('hot')); showTip(p, sel.n, tm, ev); });
        p.addEventListener('pointermove', (ev) => showTip(p, sel.n, tm, ev));
        p.addEventListener('pointerleave', () => { p.classList.remove('hot'); els.plan.querySelectorAll('.hot').forEach((t) => t.classList.remove('hot')); els.tip.classList.remove('on'); });
        p.addEventListener('click', () => { const fl = tm.flats.find((q) => q.no === no); openType({ id: sel.id, type: fl.type, flat: fl, floor: sel.n }); });
      });
    }
    // Entrance animation of the plan content
    els.wrap.classList.remove('in'); void els.wrap.offsetWidth; els.wrap.classList.add('in');
  }

  function open(sel) {
    cur = sel;
    if (!shown) { shown = true; root.classList.add('on'); }
    // step buttons: disable at the ends
    const lv = map.towers[sel.id].levels;
    root.querySelector('[data-d="1"]').disabled = sel.n >= lv[lv.length - 1].n;
    root.querySelector('[data-d="-1"]').disabled = sel.n <= lv[0].n;
    syncActions();
    return render(sel);
  }
  function close() {
    if (!shown) { onClose(); return; }
    shown = false; cur = null; token++;
    root.classList.remove('on');
    onClose();
  }

  $('.fv-x').addEventListener('click', close);

  // ---- sales actions (PR-1) ----
  const shareBtn = $('.fv-act-share'), waLink = $('.fv-act-wa');
  function floorLink(sel) {
    const u = new URL(location.href);
    for (const k of ['tower', 'floor', 'mode', 'balcony', 'tour', 'view', 'shot', 'ui', 'fv']) u.searchParams.delete(k);
    u.searchParams.set('tower', map.towers[sel.id].name);
    u.searchParams.set('floor', String(sel.n));
    u.searchParams.set('mode', getMode());
    return u.toString();
  }
  function syncActions() {
    if (!cur) return;
    const name = map.towers[cur.id].name;
    const text = `Hi, I'm interested in ${name} — Floor ${cur.n} at The Seven.`;
    waLink.href = 'https://wa.me/' + (SALES_WHATSAPP_NUMBER || '') + '?text=' + encodeURIComponent(text);
  }
  $('.fv-act-view').addEventListener('click', () => { if (cur && onView) onView({ ...cur, name: map.towers[cur.id].name }); });
  let shareTimer = 0;
  shareBtn.addEventListener('click', async () => {
    if (!cur) return;
    const link = floorLink(cur);
    let ok = false;
    try { await navigator.clipboard.writeText(link); ok = true; } catch {
      try { const ta = document.createElement('textarea'); ta.value = link; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch { ok = false; }
    }
    const label = shareBtn.querySelector('span');
    label.textContent = ok ? 'Link copied' : 'Copy failed';
    shareBtn.classList.toggle('done', ok);
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => { label.textContent = 'Share Floor'; shareBtn.classList.remove('done'); }, 1800);
  });
  root.querySelectorAll('.fv-step .fv-btn').forEach((b) => b.addEventListener('click', () => { if (cur) step(cur.id, cur.n, +b.dataset.d); }));
  window.addEventListener('keydown', (e) => {
    if (!shown || document.querySelector('.fv-lightbox.on')) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(cur.id, cur.n, e.key === 'ArrowUp' ? 1 : -1); }
  });

  // swipe down on the grabber / header closes the bottom sheet
  const grab = { y: 0, dy: 0, on: false };
  const sheetHandle = root.querySelector('.fv-grab');
  const head = root.querySelector('.fv-head');
  for (const h of [sheetHandle, head]) {
    h.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || getComputedStyle(root).getPropertyValue('--fv-sheet').trim() !== '1') return; grab.on = true; grab.y = e.clientY; grab.dy = 0; root.classList.add('drag'); h.setPointerCapture(e.pointerId); });
    h.addEventListener('pointermove', (e) => { if (!grab.on) return; grab.dy = Math.max(0, e.clientY - grab.y); root.style.transform = 'translate3d(0,' + grab.dy + 'px,0)'; });
    const end = () => { if (!grab.on) return; grab.on = false; root.classList.remove('drag'); root.style.transform = ''; if (grab.dy > 90) close(); };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  }

  /** Close the sheet but keep the floor pinned (used by "View From This Floor"). */
  function hide() {
    if (!shown) return;
    shown = false; token++;
    root.classList.remove('on');
  }

  return { open, close, hide, get isOpen() { return shown; }, flatNo };
}
