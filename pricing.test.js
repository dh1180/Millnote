// node --test pricing.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./pricing.js');
const { materials, estimate } = globalThis.Pricing;

const sample = Object.freeze({
  material: 'SUS304', length: 120, width: 12, height: 8,
  holes: 1, slots: 2, pockets: 1, taps: 0, faces: 2,
  jig: true, curved: true, tolerance: 0.1, ra: 3.2,
  hourly: 60000, markup: 0, vat: false
});

test('기존 예제의 원가 항목과 수량별 단가', () => {
  for (const [q, unit] of [[1,101500],[5,49500],[10,43000],[50,37800]]) {
    const r = estimate(sample, q);
    assert.equal(r.weight, 0.19184256);
    assert.equal(r.material, 4000);
    assert.equal(r.setup, 65000);
    assert.equal(r.minutes, 32.5);
    assert.equal(r.machining, 32500);
    assert.equal(r.unit, unit);
    assert.equal(r.low, Math.round(unit*0.8));
    assert.equal(r.high, Math.round(unit*1.2));
    assert.equal(r.subtotal, unit*q);
    assert.equal(r.total, unit*q);
    assert.equal(r.vat, 0);
    assert.ok(r.notes.length);
  }
});

test('수동 원가, 시간, 원가 가산율, 추가비, 부가세와 단가 반올림', () => {
  const s = { ...sample, materialCost: '1510', setupCost: 3002, minutes: '1.25',
    hourly: 48000, markup: 10, extra: '250', vat: true };
  const r = estimate(s, '3');
  assert.equal(r.machining, 1000);
  assert.equal(r.unit, Math.round((1510+3002/3+1000+250)*1.1));
  assert.equal(r.subtotal, 12411);
  assert.equal(r.vat, 1241);
  assert.equal(r.total, 13652);
  assert.equal(estimate({ ...sample, materialCost: 0, minutes: '0', setupCost: 0 }, 1).total, 0);
});

test('빈 수동 입력은 자동 계산으로 복귀', () => {
  const normalized = { ...sample, materialCost: '', setupCost: null, minutes: '   ',
    length: '120.0', width: '12', height: '8' };
  assert.deepEqual(estimate(normalized, '1'), estimate(sample, 1));
  assert.equal(estimate({material:'SUS304', length:120, width:12, height:8}).setup, 20000);
});

test('SM45C 단차 보스와 교차 유로의 시간, 후처리비, 주문당 셋업비', () => {
  const block = {material:'SM45C',length:65,width:40,height:55,faces:4,
    holes:1,taps:3,boss:true,cross:true,hourly:45000,extra:7500};
  const r = estimate(block,1);
  assert.equal(r.material,7100);
  assert.equal(r.minutes,60.8);
  assert.equal(r.machining,45600);
  assert.equal(r.setup,48750);
  assert.equal(r.unit,108950);
  assert.equal(estimate(block,10).unit,65075);
  assert.equal(estimate({...block,boss:false},1).minutes,39.8);
  assert.equal(estimate({...block,cross:false},1).minutes,50.7);
  assert.ok(r.notes.some(t => t.includes('보스')));
  assert.ok(r.notes.some(t => t.includes('교차 유로')));
});

test('10개 소재 모두 양의 원가와 선택 수량에 따른 고정비 분산', () => {
  assert.deepEqual(materials.map(m => m.id), ['SUS304','SUS316','AL6061','AL7075','S45C','SM45C','SS400','SS275','POM','C3604']);
  for (const m of materials) {
    const s = {...sample, material:m.id, vat:true};
    let previous = Infinity;
    for (const qty of [1,2,3,10,25,50,75,100,250,1000]) {
      const r = estimate(s,qty);
      assert.ok(r.weight > 0 && r.minutes > 0 && r.unit > 0);
      assert.ok(r.unit <= previous);
      assert.equal(r.total, r.subtotal + Math.round(r.subtotal / 10));
      previous = r.unit;
    }
  }
});

test('가공 난이도, 셋업, 소재 및 시간당 비용 변화', () => {
  const base = estimate(sample,1);
  for (const changed of [{ra:0.8},{tolerance:0.02},{slots:3},{holes:2},
    {taps:1},{pockets:2},{faces:3},{width:24},{material:'SUS316'}]) {
    assert.ok(estimate({...sample,...changed},1).minutes > base.minutes);
  }
  assert.equal(estimate({...sample,curved:false},1).minutes,22.5);
  assert.equal(estimate({...sample,jig:false},1).setup,35000);
  assert.equal(estimate({...sample,hourly:120000},1).machining,65000);
  assert.equal(estimate({...sample,hourly:120000},1).setup,130000);
});

test('입력 오류는 임의 견적 대신 명시적인 오류로 처리', () => {
  for (const q of [0, -1, 1.5, Infinity, NaN, 'x', 1e16]) {
    assert.throws(() => estimate(sample,q), RangeError);
  }
  for (const bad of [{material:'other'},{length:''},{height:-1},{width:null},
    {width:Infinity},{width:1e200},{ra:0},{holes:1.2},{taps:-1},{markup:-1},
    {faces:0},{setupCost:-100},{minutes:NaN},{extra:'bad'}]) {
    assert.throws(() => estimate({...sample,...bad},1), RangeError);
  }
});

test('public rates, round bar, supplier assumptions',()=>{
 const s={...sample,hourly:Pricing.defaultHourly,barDiameter:15,floorSetup:true};
 const r=estimate(s,1);
 assert.equal(r.rate,6800); assert.equal(r.material,3200); assert.equal(r.unit,96638);
 assert.equal(estimate({...s,material:'S45C'},1).rate,3000);
 assert.throws(()=>estimate({...s,material:'SM45C'},1));
 assert.throws(()=>estimate({...s,barDiameter:10},1));
 assert.equal(estimate({...s,faces:1,jig:false},1).setup,20000);
 assert.equal(estimate({...s,setupCost:0},1).setup,0);
 assert.equal(estimate({...s,materialCost:5500},1).material,5500);
});
test('vendor quote calibration, independent of VAT',()=>{
 for(let qty of [1,5,10,33,50]){
  for(let s of [sample,{...sample,setupCost:38000,vat:true,markup:15,extra:2300}]){
   let target=estimate({...s,hourly:71200},qty).subtotal;
   const f=Pricing.calibrate(s,qty,target);
   assert.equal(f.predicted,target);assert.equal(f.difference,0);
  }
 }
 assert.throws(()=>Pricing.calibrate(sample,1,1));
 assert.throws(()=>Pricing.calibrate({...sample,setupCost:0,minutes:0},1,4000));
 assert.throws(()=>Pricing.calibrate(sample,1,-10));
});


const shaft={material:'S45C',length:147,width:59,height:59,barDiameter:65,holes:5,pockets:1,
  faces:2,boss:true,materialCost:12500,setupCost:25000,hourly:60000,minutes:95};
test('환봉 축의 자동 공정 구분과 수동 비중, 부품당 가격, 셋업 1회',()=>{
  assert.equal(estimate(shaft,1).process.mode,'mixed');
  assert.equal(estimate({...shaft,holes:0,pockets:0},1).process.mode,'turn');
  assert.equal(estimate({...shaft,barDiameter:''},1).process.mode,'mill');
  assert.equal(estimate({...shaft,height:30},1).process.mode,'mill');
  const s={...shaft,route:'mixed',turnShare:55.263};
  const r=estimate(s,1);
  assert.deepEqual(r.process.rows.map(p=>[p.id,p.amount]),[
    ['material',12500],['turn',52500],['mill',42500],['setup',25000]
  ]);
  assert.equal(r.total,132500);
  assert.equal(estimate(s,10).total,1100000);
  for(const route of ['auto','mill','turn','mixed'])assert.equal(estimate({...s,route},1).total,r.total);
  assert.equal(estimate({...s,route:'mill'},1).process.rows[1].amount,95000);
  assert.equal(estimate({...s,route:'turn'},1).process.rows[1].amount,95000);
  for(const turnShare of [0,100,-1,NaN,101,'a']) assert.throws(()=>estimate({...s,turnShare},1));
  assert.throws(()=>estimate({...s,route:'broken'},1));
});
test('공정별 가공비, 공급가액 범위와 VAT가 모든 수량에서 정확히 일치',()=>{
  const sum=(arr,key)=>arr.reduce((total,p)=>total+p[key],0);
  for(const qty of [1,3,5,10,50,157,999999])for(const route of ['auto','turn','mixed','mill']){
    for(const input of [sample,shaft,{...sample,materialCost:0,setupCost:0,minutes:0},
      {...sample,extra:7654,markup:13.25,setupCost:20001,minutes:43.62,taps:5,boss:true,cross:true},
      {...shaft,minutes:0,materialCost:0,setupCost:3,holes:0,pockets:0}]){
      const r=estimate({...input,route,vat:true},qty), {rows,low,high}=r.process;
      assert.equal(sum(rows,'amount'),r.subtotal);
      assert.equal(sum(rows,'low'),low);
      assert.equal(sum(rows,'high'),high);
      assert.equal(low,Math.round(r.subtotal*0.8));
      assert.equal(high,Math.round(r.subtotal*1.2));
      assert.equal(r.total,r.subtotal+Math.round(r.subtotal/10));
      assert.equal(sum(rows.filter(p=>p.id==='turn'||p.id==='mill'),'amount'),r.machining*qty);
      for(const p of rows){
        if(p.parts.length)assert.equal(sum(p.parts,'amount'),p.amount);
        assert.ok(p.low<=p.amount&&p.amount<=p.high);
      }
    }
  }
});

const operations=[
  {name:'열처리',price:3000,basis:'unit'},
  {name:'검사 성적서',price:20000,basis:'order'},
  {name:'표면 연마',price:null,basis:'unit'},
  {name:'포장',price:0,basis:'order'}
];

test('추가 공정은 부품당 단가와 품목당 일회 비용을 나눠 가산율 및 세금을 적용',()=>{
  const customProcesses=operations;
  for(const qty of [1,3,10,50,999999]){
    const s={...sample,extra:500,vat:true,markup:12.5,customProcesses};
    const r=estimate(s,qty), rows=r.process.rows;
    assert.equal(r.unit,Math.round((4000+32500+500+3000+(65000+20000)/qty)*1.125));
    assert.equal(r.total,r.unit*qty+Math.round(r.unit*qty/10));
    assert.equal(r.setup,65000);
    assert.equal(r.pendingProcesses,1);
    assert.deepEqual(rows.filter(p=>p.id==='custom').map(p=>[p.label,p.amount,p.pending,p.customIndex]),[
      ['열처리',3000*qty,false,0],['검사 성적서',20000,false,1],['표면 연마',0,true,2],['포장',0,false,3]
    ]);
    for(const key of ['amount','low','high'])
      assert.equal(rows.reduce((sum,p)=>sum+p[key],0),r.process[key]);
    assert.equal(rows.find(p=>p.id==='extra').amount,500*qty);
    const supply=estimate({...s,hourly:61750},qty).subtotal;
    assert.equal(Pricing.calibrate(s,qty,supply).predicted,supply);
  }
});

test('빈 공정 목록은 구버전과 동일하고 단가 미입력과 0원을 구분',()=>{
  const expected=estimate(shaft,30);
  assert.deepEqual(estimate({...shaft,customProcesses:[]},30),expected);
  const r=estimate({...shaft,customProcesses:operations.slice(2)},30);
  assert.equal(r.pendingProcesses,1);
  assert.equal(r.total,expected.total);
  assert.ok(r.notes.some(note=>note.includes('단가 미입력 공정 1건')));
  assert.equal(estimate({...shaft,customProcesses:operations.slice(3)},30).pendingProcesses,0);
});

test('추가 공정 입력 검증, 중복 방지와 원본 분리',()=>{
  const {validateProcesses}=Pricing;
  const op={name:' CNC / 선반 & 밀링  ',price:1000000000,basis:'order',status:'ignored'};
  assert.deepEqual(validateProcesses(),[]);
  const copy=validateProcesses([op]);
  assert.deepEqual(copy,[{name:'CNC / 선반 & 밀링',price:1000000000,basis:'order'}]);
  copy[0].price=null;
  assert.equal(op.price,1000000000);
  const eight=Array.from({length:8},(_,i)=>({price:op.price,basis:op.basis,name:'공정'+i}));
  assert.deepEqual(validateProcesses(eight),eight);
  for(const list of [null,{},'공정',Array(1),[...eight,op],[null],[{name:'포장'}],
    [op,{...op,name:'cnc/선반&밀링'}],[op,{...op,name:'CNC / 선반 & 밀링',basis:'unit'}],
    [{...op,basis:'free'}],[{...op,basis:null}]]){
    assert.throws(()=>validateProcesses(list),RangeError);
    assert.throws(()=>estimate({...sample,customProcesses:list},1),RangeError);
  }
  for(const name of [false,undefined,1,'','  ','-추가','공정\n추가','가'.repeat(33),'<img>','name"','도금\u202E금액'])
    assert.throws(()=>validateProcesses([{...op,name}]),RangeError);
  for(const price of [undefined,'',true,'50',-1,1.1,NaN,Infinity,1000000001])
    assert.throws(()=>validateProcesses([{...op,price}]),RangeError);
});

test('추가 공정 가격의 합이 안전한 원화 정수 범위를 넘으면 계산하지 않음',()=>{
  const customProcesses=Array.from({length:8},(_,i)=>({name:'열처리'+i,basis:'unit',price:1e9}));
  assert.throws(()=>estimate({...sample,customProcesses},999999),RangeError);
});

const research=Object.freeze({
  date:'2026-12-27',reply:'공개 단가를 참고한 추정치입니다.',
  searched:true,source:'https://rates.example.org/path?q=cost',qty:12
});
test('AI 가격 근거는 별도로 복제되고 변경 수량은 재확인을 표시',()=>{
  const items=[{...operations[0],estimate:research},
    {...operations[1],estimate:{...research,qty:null,searched:false,source:''}}];
  const customProcesses=Pricing.validateProcesses(items);
  assert.deepEqual(customProcesses,items);
  assert.notEqual(customProcesses[0].estimate,research);
  assert.deepEqual(Pricing.validateProcesses(JSON.parse(JSON.stringify(customProcesses))),items);
  const s={...sample,customProcesses,markup:12.5,vat:true};
  const r=estimate(s,12),changed=estimate(s,24);
  assert.equal(r.estimatedProcesses,2);
  assert.equal(r.recheckProcesses,0);
  assert.equal(changed.recheckProcesses,1);
  assert.equal(changed.process.rows.find(p=>p.customIndex===0).estimate.qty,12);
  assert.equal(changed.total,estimate({...s,customProcesses:operations.slice(0,2)},24).total);
  assert.equal(changed.process.rows.find(p=>p.customIndex===1).amount,20000);
  assert.ok(changed.notes.some(line=>line.includes('재확인')));
});

test('AI 추정 근거에 금액, 설명, 날짜, 수량 및 검색 출처 검증',()=>{
  const check=estimate=>Pricing.validateProcesses([{...operations[0],estimate}]);
  for(const bad of [null,'',{},[],{...research,searched:false},{...research,searched:1},
      ...['','english','가'.repeat(301),'가격 https://example.org','가격 www.test.com','가격 example.org'].map(reply=>({...research,reply})),
      ...['http://example.org','https:///','https://a@wrong.test','javascript:foo','https://a b','https://x/'+ 'p'.repeat(341)].map(source=>({...research,source})),
      ...['2026-02-29','2026-12-45','2026-1-01','2024-03-01T00:00:00Z'].map(date=>({...research,date})),
      ...[-1,1.25,0,'3',true,Infinity].map(qty=>({...research,qty}))]){
    assert.throws(()=>check(bad),RangeError);
  }
  assert.throws(()=>Pricing.validateProcesses([{...operations[2],estimate:research}]),RangeError);
  assert.equal(check({...research,date:'2024-02-29',source:''})[0].estimate.source,'');
});

test('AI 추정액은 공정별 표시와 출력에서 도메인만 공개하고 수량 변경을 안내',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const view=vm.createContext({$:()=>({}),summary:()=>'',esc:String,num:String,
    won:n=>n+'원',row:(a,b)=>a+' '+b,URL});
  vm.runInContext(fs.readFileSync(require.resolve('./process.js'),'utf8'),view);
  const s={...sample,qty:4,customProcesses:[{...operations[0],estimate:research}]};
  const r=estimate(s,4),p=r.process.rows.find(p=>p.estimate);
  for(const html of [view.processRow(p,true,new Set()),view.processSummary([r]),view.processPrint(s,r),
      view.groupProcessPrint([{spec:s,name:'예제'}],[r])]){
    for(const text of ['AI 추정','2026-12-27','개당','12개 기준','재확인','rates.example.org'])assert.ok(html.includes(text),text);
    assert.ok(!html.includes('/path?q=cost')&&!html.includes(research.reply));
  }
});
