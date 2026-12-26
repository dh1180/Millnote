'use strict';

// Only the preview is transformed. The original image sent for analysis is unchanged.
function installDrawingZoom(doc, android, enabled) {
 const get = id => doc.getElementById(id);
 const stage = get('stage'), art = get('art'), win = doc.defaultView;
 const pointers = new Map();
 const clamp = (value, max) => Math.min(max, Math.max(-max, value));
 let view = {scale: 1, x: 0, y: 0};
 let pinch = null, mayScroll = false;

 function render(scale, x, y) {
  const b = stage.getBoundingClientRect();
  x = clamp(x, b.width * (scale - 1) / 2);
  y = clamp(y, b.height * (scale - 1) / 2);
  view = {scale, x, y};
  stage.classList.toggle('zoomed', scale > 1);
  art.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  get('fit').textContent = Math.round(scale * 100) + '%';
 }
 function cancel() {
  for (const id of pointers.keys()) {
   if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }
  pointers.clear();
  pinch = null;
  mayScroll = false;
 }
 function fit() {
  cancel();
  render(1, 0, 0);
 }
 function centered(x, y) {
  const b = stage.getBoundingClientRect();
  return {x: x - b.left - b.width / 2, y: y - b.top - b.height / 2};
 }
 // Preserve the drawing point beneath the moving midpoint. Always use the
 // initial two-finger span so clamping at 1x/10x doesn't accumulate drift.
 function scaleFrom(base, factor, from, to) {
  const scale = Math.min(10, Math.max(1, base.scale * factor));
  const ratio = scale / base.scale;
  render(scale, to.x - (from.x - base.x) * ratio, to.y - (from.y - base.y) * ratio);
 }
 function step(factor, anchor = {x: 0, y: 0}) {
  if (!enabled() || pointers.size) return;
  scaleFrom(view, factor, anchor, anchor);
 }
 function pair() {
  const [a, b] = pointers.values();
  return {
   span: Math.hypot(a.x - b.x, a.y - b.y),
   center: centered((a.x + b.x) / 2, (a.y + b.y) / 2)
  };
 }

 // A browser can otherwise take over a vertical pinch as native scrolling.
 // Keep single-finger page scrolling at 100% and leave buttons alone.
 art.style.touchAction = 'none';
 stage.onpointerdown = e => {
  if (!enabled() || e.button !== 0 || e.target.closest('button,#zoom,#busy') ||
      pointers.size >= 2 || (e.pointerType === 'mouse' && view.scale === 1)) return;
  stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
  mayScroll = pointers.size === 1 && e.pointerType === 'touch' && view.scale === 1;
  if (pointers.size === 2) pinch = {...pair(), base: view};
 };
 stage.onpointermove = e => {
  const point = pointers.get(e.pointerId);
  if (!point) return;
  if (!enabled()) return cancel();
  pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pinch) {
   const current = pair();
   if (pinch.span < 2) pinch = {...current, base: view};
   else scaleFrom(pinch.base, current.span / pinch.span, pinch.center, current.center);
  } else if (view.scale > 1) {
   render(view.scale, view.x + e.clientX - point.x, view.y + e.clientY - point.y);
  } else if (mayScroll && !doc.fullscreenElement && !doc.body.classList.contains('expanded')) {
   win.scrollBy(0, point.y - e.clientY);
  }
 };
 function release(e) {
  if (pointers.delete(e.pointerId)) pinch = null;
 }
 stage.onpointercancel = stage.onpointerup = release;
 stage.onlostpointercapture = e => { if (e.target === stage) release(e); };
 win.addEventListener('blur', cancel);
 win.addEventListener('resize', () => {
  cancel();
  render(view.scale, view.x, view.y);
 });
 get('fit').onclick = fit;
 get('plus').onclick = () => step(1.3);
 get('minus').onclick = () => step(1 / 1.3);
 get('full').onclick = () => {
  if (android) {
   const expanded = doc.body.classList.toggle('expanded');
   get('full').title = expanded ? '확대 화면 닫기' : '전체 화면';
   fit();
  } else if (doc.fullscreenElement) doc.exitFullscreen();
  else stage.requestFullscreen();
 };
 stage.onwheel = e => {
  if (!enabled() || !e.deltaY || (!e.ctrlKey && !doc.fullscreenElement)) return;
  e.preventDefault();
  step(e.deltaY > 0 ? 0.85 : 1.18, centered(e.clientX, e.clientY));
 };
 return fit;
}

if (typeof module !== 'undefined') module.exports = installDrawingZoom;
