// Floor plan card: a frosted-glass sheet (right side on desktop, bottom sheet on mobile) with the typical floor plan of
// the pinned tower, flats coloured by type, a type legend and a floor stepper. Built lazily on the first pin.
import { fetchJson } from '../net.js';
import { buildPlan } from './planSvg.js';

const flatNo = (floor, no) => String(floor * 100 + no).padStart(4, '0');

// Sales WhatsApp for unit inquiries (country code, no +).
export const SALES_WHATSAPP_NUMBER = '923378392136';

/** Deep link to a floor (?tower=Nexus&floor=12), a unit (&unit=1201) or an apartment type (&type=C), built from the current URL. */
export function unitLink({ tower, floor, unit = null, type = null, mode = null }) {
  const u = new URL(location.href);
  for (const k of ['tower', 'floor', 'mode', 'balcony', 'tour', 'view', 'shot', 'ui', 'fv', 'unit', 'type', 'orbit']) u.searchParams.delete(k);
  u.hash = '';
  u.searchParams.set('tower', tower);
  u.searchParams.set('floor', String(floor));
  if (unit) u.searchParams.set('unit', String(unit));
  else if (type) u.searchParams.set('type', String(type));
  if (mode) u.searchParams.set('mode', mode);
  return u.toString();
}

/** Copy text to the clipboard, falling back to a hidden textarea. Resolves true on success. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
  }
}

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
      <div class="fv-planwrap"><div class="fv-plan"></div><div class="fv-tip"></div><div class="fv-skel"></div></div>
      <div class="fv-legend-h"></div>
      <div class="fv-legend" role="list"></div>
      <p class="fv-note"></p>
    </div>
    <footer class="fv-actions">
      <button type="button" class="fv-act fv-act-view"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span>View From This Floor</span></button>
      <div class="fv-act-row">
        <button type="button" class="fv-act fv-act-share"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4l4 4M5 13v5a2 2 0 002 2h10a2 2 0 002-2v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Share Floor</span></button>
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

  // Hover tooltip anchored to the hovered flat (not the cursor) with a real "View in 3D" button.
  let tipTimer = 0, tipFlat = null, tipOpen = null;
  function hideTip() {
    clearTimeout(tipTimer); tipTimer = 0;
    els.tip.classList.remove('on');
    if (tipFlat) { tipFlat.p.classList.remove('hot'); tipFlat = null; }
    els.plan.querySelectorAll('.hot').forEach((t) => t.classList.remove('hot'));
  }
  function scheduleHideTip() { clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 140); }
  function showTip(p, floor, tm) {
    clearTimeout(tipTimer); tipTimer = 0;
    const fl = tm.flats.find((q) => q.no === +p.dataset.no);
    if (!fl) return;
    if (tipFlat && tipFlat.p !== p) tipFlat.p.classList.remove('hot');
    tipFlat = { p, no: fl.no };
    tipOpen = () => openType({ id: selId(), type: fl.type, flat: fl, floor });
    els.tip.innerHTML = '<b>' + tm.name + ' ' + flatNo(floor, fl.no) + '</b><span>' + typeName(tm, fl.type) + '</span><button type="button" class="fv-tip-btn">View in 3D</button>';
    els.tip.classList.add('on');
    // centre of the flat as drawn (it lifts on hover), clamped so the tooltip stays inside the plan wrapper
    const r = els.wrap.getBoundingClientRect(), pr = p.getBoundingClientRect();
    const tw = els.tip.offsetWidth, th = els.tip.offsetHeight, pad = 6;
    const cx = pr.left + pr.width / 2 - r.left, cy = pr.top + pr.height / 2 - r.top;
    const x = Math.min(Math.max(cx, tw / 2 + pad), Math.max(tw / 2 + pad, r.width - tw / 2 - pad));
    let y = cy - 6, anchor = '-100%';                                        // sit just above the flat's centre
    if (y - th < pad) { y = cy + 6; anchor = '0%'; }                         // no room above: show below the centre
    if (anchor === '0%' && y + th > r.height - pad) y = Math.max(pad, r.height - pad - th);
    els.tip.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) translate(-50%,' + anchor + ')';
  }
  const selId = () => (cur ? cur.id : null);
  els.tip.addEventListener('pointerenter', () => { clearTimeout(tipTimer); tipTimer = 0; });
  els.tip.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') scheduleHideTip(); });
  els.tip.addEventListener('click', (e) => { if (!e.target.closest('.fv-tip-btn') || !tipOpen) return; const fn = tipOpen; hideTip(); fn(); });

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
    hideTip();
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
        p.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'touch') return; p.parentNode.appendChild(p); els.plan.querySelectorAll('.hot').forEach((t) => t.classList.remove('hot')); p.classList.add('hot'); els.plan.querySelectorAll('.num[data-no="' + no + '"],.tag[data-no="' + no + '"]').forEach((t) => t.classList.add('hot')); showTip(p, sel.n, tm); });
        p.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'touch') return; scheduleHideTip(); });
        p.addEventListener('click', () => { const fl = tm.flats.find((q) => q.no === no); hideTip(); openType({ id: sel.id, type: fl.type, flat: fl, floor: sel.n }); });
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
    return render(sel);
  }
  function close() {
    if (!shown) { onClose(); return; }
    shown = false; cur = null; token++; hideTip();
    root.classList.remove('on');
    onClose();
  }

  $('.fv-x').addEventListener('click', close);

  // ---- sales actions (PR-1) ----
  const shareBtn = $('.fv-act-share');
  function floorLink(sel) {
    return unitLink({ tower: map.towers[sel.id].name, floor: sel.n, mode: getMode() });
  }
  $('.fv-act-view').addEventListener('click', () => { if (cur && onView) onView({ ...cur, name: map.towers[cur.id].name }); });
  let shareTimer = 0;
  shareBtn.addEventListener('click', async () => {
    if (!cur) return;
    const ok = await copyText(floorLink(cur));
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
    shown = false; token++; hideTip();
    root.classList.remove('on');
  }

  return { open, close, hide, get isOpen() { return shown; }, flatNo };
}
