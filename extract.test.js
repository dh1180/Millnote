// node extract.test.js
'use strict';
const assert = require('node:assert/strict');
require('./extract.js');
const {parse} = globalThis.Extract;
const base = {material: 'SUS304', length: 120, width: 12, height: 8};
function check(text, expected) {
  const {candidates, ...values} = parse(text);
  assert.deepEqual(values, expected, text);
  assert.ok(candidates.length <= 12);
  assert.ok(candidates.every(n => Number.isFinite(n) && n > 0));
  assert.equal(new Set(candidates).size, candidates.length);
  return candidates;
}
for (const line of [
  'SUS304 120 x 12 x 8 mm',
  'sUs 3O4 120,0 × 12,0 × 8,0',
  'STS 304 120.0L x 12.0W x 8T',
  'S U S 304 120  L  12 W 8 T',
  'SS304 120mm*12mm*8mm',
  'AISI-304 Ø12 x 120L THK. 8',
  'SUS304 ⌀12 L120 T8',
  'ＳＵＳ３０４　１２０ × １２ × ８ ㎜',
  '소재 SUS304 가로 120, 세로 12, 높이 8',
  'KS D 3698 STS304 전장 120 외경 Φ12 두께 8',
  'MATERIAL: 304\nWIDTH=12.0MM\nTHICKNESS 8\nLENGTH 120',
  'SUS304 L120 W12 T8\nSUS304 120×12×8'
]) {
  assert.deepEqual(check(line,base).sort((a,b) => a-b), [8,12,120]);
}
check('MATERIAL: SUS304\n120 x 12 x 8 mm\nRa 3.2\nTHRU\na STS304', {...base,ra:3.2});
check('MATERIAL: SUS304\n120 x 12 x 8 mm\nRa 3.2\n2x THRU\nSTS304\n120\nLd HI 12\n재질: STS304\n전장 120\n너비 12\n두께 8\n장공 2개',
  {...base,ra:3.2,slots:2});
check('재질 SUS304 전장 120 외경 12 두께 8 홀 1 장공 2',base);
check('SUS304 120±0.1x12±0.1x8mm',{...base,tolerance:0.1});
check('2 SLOT 1 HOLE 3 POCKETS 2 TAPS', {slots:2,holes:1,pockets:3,taps:2});
check('STS304 전장 120.0mm 외경 Ø12.0(±0.1) 두께 8.0mm 홀 1개 장공 2개 포켓 1개 탭 3개 곡면 가공 소프트죠 제작 양면 가공 Ra 3.2 이하',
  {...base, holes:1, slots:2, pockets:1, taps:3, curved:true, jig:true, faces:2, tolerance:0.1, ra:3.2});
check('S45C 가로 100, 세로 80, 두께 10, 홀4개, 장공2개, 탭홀3개, 포켓1개',
  {material:'S45C',length:100,width:80,height:10,holes:4,slots:2,taps:3,pockets:1});
check('AL 6061-T6 4X Ø5 THRU 2-M6x1, 1-SLOT 3 POCKETS ±.05 RA1.6μm',
  {material:'AL6061',holes:4,taps:2,slots:1,pockets:3,tolerance:0.05,ra:1.6});
check('AL7075 2 M6 TAPS 3-Ø8 4면 가공', {material:'AL7075',taps:2,holes:3,faces:4});
check('STS 316 2개 장공 탭: 4 홀: 5', {material:'SUS316',slots:2,taps:4,holes:5});
check('POM 5×5×5mm', {material:'POM',length:5,width:5,height:5});
check('MATERIAL: C3604BD 2 FACES: 4 TOL + / - 0.02', {material:'C3604',faces:4,tolerance:0.02});
check('SS400 홀 2개 홀 3개', {material:'SS400'});
assert.deepEqual(check('SM45C (대체 SS275) 100 × 40 × 25 mm 단차 보스, 내부 교차 유로, M12 x 1.5',
  {material:'SM45C', length:100, width:40, height:25, boss:true, cross:true}),[100,40,25]);
assert.deepEqual(check('재질 KS D 3752 SM45C\n대체 재질\nKS D 3503 SS275\n2-M12x1.5-6H',
  {material:'SM45C',taps:2}),[]);
check('SM 45 C (SS275로 대체 가능)', {material:'SM45C'});
check('SM45C (ALTERNATIVE MATERIAL: SS275)', {material:'SM45C'});
check('SM45C 대체재료 : KS D 3503 (SS275)', {material:'SM45C'});
check('SUS304 (대체 ASTM A564, 630 A)', {material:'SUS304'});
check('SS 275 (대체 S45C)', {material:'SS275'});
check('SM45C / S45C', {});
check('S45C M12 x 1.5', {material:'S45C'});
check('STEPPED BOSSES, CROSSED FLUID PASSAGES', {boss:true,cross:true});
check('단차형 보스, 교차 유로 없음', {boss:true});
check('단차 보스 없음, 유로 교차', {cross:true});
check('탭홀 1개, Ø8 관통, 평면 보스', {taps:1});
check('SM45C 100 x 40 x 25 M12 x 1.5 TAP', {material:'SM45C',length:100,width:40,height:25});
for (const text of ['M12 x 1.5', 'M 12 × 1.5 X 20', 'M12x1.5-6H', 'M12×P1.5', '대체 SS275',
  '대체재료 : KS D 3503 SS275', 'SS275 대체 가능', 'ALTERNATE MATERIAL: SS275', '대체 재질\nSS275',
  '대체재료 (SS275)', '대체 재료\n일반구조용강 SS275', '대체 가능 소재 : 일반 구조용 강재 (KS D 3503 SS275)']) {
  assert.deepEqual(check(text, {}), []);
}
assert.deepEqual(check('KS D 3698 STS304\nASTM A564, 630 A\n3. 일반공차 KS B ISO 2768-mK\n4. 규격에 지정 않은 표면 거칠기 Ra3.2 이하\n5. 날카로운 모서리 제거',
  {material:'SUS304',ra:3.2}), []);
assert.deepEqual(check('ISO2768-mK Ra 3.2 1:2 ±0.1 수량 50 2025-01-29', {ra:3.2,tolerance:0.1}), []);
assert.deepEqual(check('Ø 5 HOLES', {}), [5]);
assert.deepEqual(check('120.0 12.0 8.0 120.0',{}), [120,12,8]);
assert.deepEqual(check('o\n8\nAMI fi',{}),[8]);
assert.deepEqual(check('M6x1.0',{}),[]);
check('SUS 304L', {});
check('SUS304, SUS316', {});
check('L100 W25 T8 L95', {width:25,height:8});
check('40×20×5 100×90×8', {});
check('Ø12.0 ±0.1 Ra3.2 Ra1.6 ±0.2', {});
check('포켓 Ø5 장공 M8 홀', {});
check('곡면 없음 지그 불필요', {});
check('100x50', {});
check('0x100x50', {});
for (const marker of ['INCH','단위 IN','in','cm','인치','"','″']) {
  assert.deepEqual(check('SUS304 4 x 2 x 1 ' + marker,{material:'SUS304'}), []);
}
for (const text of [null, undefined, 'none', 'x'.repeat(200000)]) check(text, {});
assert.equal(check(Array.from({length:100},(_,i)=>i+1).join(' '),{}).length,12);
console.log('extract OK');

const {roundHint}=globalThis.Extract;
for(const name of ['D150x42L.pdf · 1쪽','⌀150 × 42L.PNG','Φ150X42L','Ｄ１５０ｘ４２Ｌ.pdf']){
  assert.deepEqual(roundHint(name,{length:'42'}),{length:42,width:150,height:150});
}
assert.deepEqual(roundHint('Ø34.5x13.2L'),{length:13.2,width:34.5,height:34.5});
for(const name of ['12x15L.pdf','D12x15.pdf','D0x15L','D12000x2L','D1x2L-in.pdf','2-D12x13L','D12x13Lx20','D12x13L.pdf.bak']){
  assert.equal(roundHint(name),null);
}
assert.equal(roundHint('D12x15L.pdf',{height:7}),null);
assert.equal(roundHint('D12x15L.pdf',{width:13}),null);
assert.equal(roundHint('D12x15L.pdf',{length:'20'}),null);
assert.equal(parse('D150x42L.pdf').height,undefined);
