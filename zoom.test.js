// node --test zoom.test.js
const {test} = require('node:test');
const assert = require('node:assert/strict');
const installDrawingZoom = require('./zoom.js');

function setup(android = true) {
 const listeners = {}, captured = new Set(), controls = {};
 const win = {
  scrollY: 0,
  scrollBy(x, y) { this.scrollY += y; },
  addEventListener(name, cb) { listeners[name] = cb; }
 };
 function element() {
  const classes = new Set();
  return {
   style: {}, classList: {
    contains: name => classes.has(name),
    toggle(name, on = !classes.has(name)) {
     if (on) classes.add(name); else classes.delete(name);
     return on;
    }
   }
  };
 }
 const doc = {
  body: element(), defaultView: win,
  getElementById(id) { return controls[id] ??= element(); }
 };
 const stage = doc.getElementById('stage');
 stage.getBoundingClientRect = () => ({left: 40, top: 90, width: 400, height: 200});
 stage.setPointerCapture = id => captured.add(id);
 stage.hasPointerCapture = id => captured.has(id);
 stage.releasePointerCapture = id => captured.delete(id);
 const state = {enabled: true};
 const reset = installDrawingZoom(doc, android, () => state.enabled);
 reset();
 // Use coordinates relative to the stage center and exercise the registered handlers.
 function event(type, id, x = 0, y = 0, props = {}) {
  stage['onpointer' + type]({
   button: 0, pointerType: 'touch', pointerId: id, clientX: 240 + x, clientY: 190 + y,
   target: {closest: () => null}, ...props
  });
 }
 function check(scale, x = 0, y = 0) {
  assert.equal(controls.art.style.transform, `translate(${x}px,${y}px) scale(${scale})`);
  assert.equal(controls.fit.textContent, Math.round(scale * 100) + '%');
  assert.equal(stage.classList.contains('zoomed'), scale > 1);
 }
 return {event, check, controls, stage, state, listeners, win, reset, captured};
}

test('두 손가락을 벌리고 오므리면 100%에서 확대 후 축소', () => {
 const {event, check} = setup();
 event('down', 3, -40); event('down', 7, 40);
 event('move', 3, -80); event('move', 7, 80);
 check(2);
 event('move', 7, 20); event('move', 3, -20);
 check(1);
});

test('중앙에서 벗어난 수직 핀치도 최초 도면 지점을 두 손가락 사이에 유지', () => {
 const {event, check} = setup();
 event('down', 1, 40, -10); event('down', 2, 40, 30);
 event('move', 2, 55, 40); event('move', 1, 55, -40);
 check(2, -25, -20);
});

test('대각선 확대 후 한 손가락을 떼면 남은 손가락으로 바로 이동', () => {
 const {event, check} = setup();
 event('down', 1, -30, -40); event('down', 2, 30, 40);
 event('move', 1, -60, -80); event('move', 2, 60, 80);
 event('up', 1); event('move', 2, 82, 60);
 check(2, 22, -20);
 event('move', 2, 900, -900);
 check(2, 200, -100);
});

test('동일 좌표 터치의 0 나눗셈 방지, 10배 상한에서 다시 축소', () => {
 const {event, check} = setup();
 event('down', 1); event('down', 2);
 event('move', 1, -10);
 check(1);
 event('move', 1, -110); event('move', 2, 110);
 check(10, 50, 0);
 event('move', 1, -15); event('move', 2, 15);
 check(3, 15, 0);
});

test('세 번째 손가락과 버튼 터치 무시, 캡처 손실과 취소 시 복구', () => {
 const {event, check, stage} = setup();
 event('down', 0, 200, 0, {target: {closest: () => ({})}});
 event('down', 1, -20); event('down', 2, 20); event('down', 3, 40);
 event('move', 3, 80); event('up', 3);
 event('move', 1, -40); event('move', 2, 40);
 check(2);
 stage.onlostpointercapture({pointerId: 1, target: stage});
 event('cancel', 2);
 event('move', 1, -60); event('move', 2, 60);
 check(2);
});

test('배율 버튼과 품목 전환 시 진행 중이던 터치도 초기화', () => {
 const {event, check, controls, captured, reset} = setup();
 controls.plus.onclick();
 check(1.3);
 controls.minus.onclick();
 check(1);
 event('down', 1, -30); event('down', 2, 30);
 event('move', 2, 90);
 reset();
 assert.equal(captured.size, 0);
 event('move', 1, -90);
 check(1);
});

test('100%에서 한 손가락은 페이지 이동, 전체 화면에서 페이지 고정', () => {
 const {event, controls, win, check} = setup();
 event('down', 1); event('move', 1, 0, -60); event('up', 1);
 assert.equal(win.scrollY, 60);
 controls.full.onclick();
 event('down', 1); event('move', 1, 0, -40); event('up', 1);
 assert.equal(win.scrollY, 60);
 controls.plus.onclick();
 controls.full.onclick();
 check(1);
});

test('일반 휠은 페이지 이동, Ctrl+휠은 확대, 마우스 드래그는 이동', () => {
 const {event, check, stage} = setup(false);
 let prevented = 0;
 const wheel = {deltaY: -1, clientX: 240, clientY: 190, preventDefault() { prevented++; }};
 stage.onwheel(wheel); check(1);
 stage.onwheel({...wheel, ctrlKey: true}); check(1.18);
 assert.equal(prevented, 1);
 event('down', 5, 0, 0, {pointerType: 'mouse'});
 event('move', 5, 12, 8, {pointerType: 'mouse'});
 check(1.18, 12, 8);
});

test('빈 도면, 분석 중, 창 포커스 해제 후에는 도면 이동 중지', () => {
 const {state, event, check, controls, listeners} = setup();
 state.enabled = false;
 controls.plus.onclick(); event('down', 1, 15);
 state.enabled = true;
 event('down', 2, -15); event('move', 2, -80);
 check(1);
 listeners.blur();
 controls.plus.onclick();
 event('down', 3); state.enabled = false;
 event('move', 3, 10);
 check(1.3);
});
