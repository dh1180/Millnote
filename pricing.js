/* MCT 3축 개산용 모델. 단가는 견적 연습용 가정이며 실시간 시세가 아니다.
 * 입력 단위는 mm, Ra µm, 원, 분, %. density는 g/cm³, rate는 원/kg.
 * 홀, 탭, 장공, 포켓은 서로 중복되지 않는 독립 형상 수로 센다.
 */
(function (root) {
  'use strict';

  const materials = Object.freeze([
    { id: 'SUS304', label: 'SUS304', density: 7.93, rate: 10500 },
    { id: 'SUS316', label: 'SUS316', density: 7.98, rate: 14500 },
    { id: 'AL6061', label: 'AL6061', density: 2.70, rate: 8500 },
    { id: 'AL7075', label: 'AL7075', density: 2.81, rate: 14500 },
    { id: 'S45C',   label: 'S45C',   density: 7.85, rate: 3500 },
    { id: 'SM45C',  label: 'SM45C',  density: 7.85, rate: 3500 },
    { id: 'SS400',  label: 'SS400',  density: 7.85, rate: 2800 },
    { id: 'SS275',  label: 'SS275',  density: 7.85, rate: 2800 },
    { id: 'POM',    label: 'POM',    density: 1.41, rate: 12500 },
    { id: 'C3604',  label: 'C3604',  density: 8.50, rate: 15000 }
  ].map(Object.freeze));

  const timeFactor = {
    SUS304: 1, SUS316: 1.15, AL6061: 0.60, AL7075: 0.68,
    S45C: 0.84, SM45C: 0.84, SS400: 0.78, SS275: 0.78, POM: 0.55, C3604: 0.62
  };
  const blank = value => value == null || (typeof value === 'string' && !value.trim());

  function read(value, label, fallback, positive, integer) {
    if (blank(value)) value = fallback;
    const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isFinite(n) || n < 0 || (positive && n === 0) ||
        (integer && !Number.isSafeInteger(n))) {
      throw new RangeError(label + ' 항목에 ' + (positive ? '0보다 큰 ' : '0 이상의 ') +
        (integer ? '정수' : '숫자') + '를 입력해 주세요.');
    }
    return n;
  }

  // 공개 가이드의 공통 구간(55,000~60,000원/시간)의 중간값.
  // 환봉은 서브원 판매가를 중량으로 환산. 상세 규격과 적용 한계는 RATES.md 참고.
  const defaultHourly = 57500;
  const bars = Object.freeze({ SUS304: 6800, S45C: 3000 });

  function estimateSpec(s) {
    return [s.material||'',...['length','width','height','barDiameter','tolerance','ra']
      .map(k=>Number(s[k])||0)].join('|');
  }
  function validateEstimate(meta) {
    if (!meta || typeof meta!=='object' || Array.isArray(meta) ||
        !['reply','source','searched','date','qty'].every(k=>Object.hasOwn(meta,k)))
      throw new RangeError('AI 추정 근거를 확인하세요.');
    const {reply,source,searched,date,qty}=meta;
    if (typeof reply!=='string'||reply.length>300||!/[가-힣]/.test(reply)||
        /[a-z][a-z\d+.-]*:\/\/|\b(?:[a-z\d-]+\.)+[a-z]{2,}\b|www\./i.test(reply))
      throw new RangeError('AI 추정 근거에는 주소를 제외한 300자 이내의 한국어 설명이 필요합니다.');
    if (typeof searched!=='boolean'||typeof source!=='string'||source.length>350)
      throw new RangeError('AI 추정 출처 형식을 확인하세요.');
    if (source) {
      let url;
      try { url=new URL(source); } catch { /* Rejected below. */ }
      if (!searched || !/^https:\/\/[^/]/i.test(source) || /[\s\\\x00-\x1f\x7f]/.test(source) ||
          !url?.hostname || url.protocol!=='https:' || url.username || url.password)
        throw new RangeError('검색 출처는 유효한 HTTPS 주소만 사용할 수 있습니다.');
    }
    if (typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
        !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
      throw new RangeError('AI 추정 조회일을 확인하세요.');
    if (qty!==null&&(!Number.isSafeInteger(qty)||qty<1))
      throw new RangeError('AI 추정 기준 수량을 확인하세요.');
    const info={reply:reply.trim(),source,searched,date,qty};
    if(typeof meta.spec==='string' && meta.spec.length<=180)info.spec=meta.spec;
    return info;
  }

  // Both the chat editor and saved quotes enter the same validation path.
  // Null is an unquoted operation. A deliberate zero is a quoted operation.
  function validateProcesses(list=[]) {
    if (!Array.isArray(list) || list.length>8)
      throw new RangeError('추가 공정은 품목당 최대 8개까지 입력할 수 있습니다.');
    const names=new Set(), result=[];
    for (const item of list) {
      if (!item || typeof item!=='object' || Array.isArray(item) ||
          !['name','price','basis'].every(k=>Object.hasOwn(item,k)))
        throw new RangeError('추가 공정의 이름, 단가와 적용 기준을 확인하세요.');
      const name=typeof item.name==='string'?item.name.trim():'';
      if (!/^[가-힣a-zA-Z0-9][가-힣a-zA-Z0-9 .,+\/()·%&_-]{0,31}$/u.test(name))
        throw new RangeError('공정명은 한글, 영문 또는 숫자로 시작하는 32자 이내로 입력하세요.');
      const key=name.replaceAll(' ','').toLowerCase();
      if (names.has(key)) throw new RangeError('이미 추가한 공정입니다. 기존 공정을 수정하세요.');
      names.add(key);
      const {price,basis}=item;
      if (price!==null && (!Number.isSafeInteger(price) || price<0 || price>1e9))
        throw new RangeError('공정 단가는 0~1,000,000,000원 사이 정수로 입력하거나 비워 두세요.');
      if (basis!=='unit' && basis!=='order') throw new RangeError('공정비 적용 기준을 확인하세요.');
      const entry={name,price,basis};
      if (Object.hasOwn(item,'estimate')) {
        if (price===null) throw new RangeError('AI 추정 공정에는 금액이 필요합니다.');
        entry.estimate=validateEstimate(item.estimate);
      }
      result.push(entry);
    }
    return result;
  }

  // Split the original time model. Cumulative rounding keeps even a manually
  // overridden machining price intact when it is shown as multiple operations.
  function splitCost(parts, amount) {
    const sum = parts.reduce((n,p)=>n+p.time,0);
    let running=0, previous=0;
    return parts.map(p=>{
      running+=p.time;
      const next=Math.round(amount*(running/sum)), cost=next-previous;
      previous=next;
      return {label:p.label, amount:cost};
    });
  }

  function processPrices(s, r, count, body, features, extra, markup, setupMin, custom) {
    const route=s.route || 'auto';
    if (!['auto','turn','mill','mixed'].includes(route)) throw new RangeError('가공 방식을 확인하세요.');
    const round=r.diameter>0 && Number(s.width)===Number(s.height);
    const mode=route==='auto' ? (round ? (features.length ? 'mixed':'turn') : 'mill') : route;
    const mixed=mode==='mixed', turning=mode!=='mill';
    const weights=parts=>parts.reduce((sum,p)=>sum+p.time,0);
    const inferred=features.length ? 100*weights(body)/(weights(body)+weights(features)) : 50;
    const share=mixed ? read(route==='mixed'?s.turnShare:null,'선반 비중',inferred,true) : turning ? 100 : 0;
    if (mixed && share>=100) throw new RangeError('복합 가공의 선반 비중은 0% 초과, 100% 미만으로 입력하세요.');
    const turn=Math.round(r.machining*(share/100)), mill=r.machining-turn;
    const rows=[];
    const add=(id,label,detail,amount,parts=[])=>rows.push({id,label,detail,amount,parts});
    const stock = r.diameter ? '환봉 Ø'+r.diameter : '각재';
    add('material','소재비',s.material+' '+stock+' · '+(blank(s.materialCost)?'절단비 포함':'직접 입력'),r.material*count);
    const all=body.concat(features);
    if (turning) {
      const ops=(mixed?body:all).map((p,i)=>i? p : {...p,label:'외경 · 단면 가공'});
      add('turn','선반 (CNC/범용)',s.turnText || ops.map(p=>p.label).join(' · '),turn*count,splitCost(ops,turn*count));
    }
    if (mode!=='turn') {
      const ops=!mixed ? all : features.length ? features : [{label:'추가 밀링',time:1}];
      add('mill','밀링 / MCT',s.millText || ops.map(p=>p.label).join(' · '),mill*count,splitCost(ops,mill*count));
    }
    add('setup','셋업 및 프로그램','주문당 1회 · CAM · '+Number(s.faces||1)+'방향'+(s.jig?' · 전용 지그':'')+
      (blank(s.setupCost)?' · '+setupMin+'분':' · 직접 입력'),r.setup);
    if(extra) add('extra','마감 · 추가비','개당 추가비 × 수량',extra*count);
    custom.forEach(({name,price,basis,estimate},customIndex)=>{
      const unit=basis==='unit', pending=price===null;
      const detail=unit
        ? pending?'개당':'개당 '+price.toLocaleString('ko-KR')+'원 × '+count.toLocaleString('ko-KR')+'개'
        : '이 품목에 1회';
      const item={id:'custom',label:name,detail,amount:pending?0:price*(unit?count:1),parts:[],customIndex,pending};
      if(estimate){
        item.estimate=estimate;
        item.specChanged=!!estimate.spec&&estimate.spec!==estimateSpec(s);
        item.recheck=item.specChanged||(estimate.qty!==null && estimate.qty!==count);
      }
      rows.push(item);
    });
    const raw=rows.reduce((n,p)=>n+p.amount,0), margin=Math.round(raw*markup/100);
    if(margin) add('markup','원가 가산액','원가의 '+markup+'%',margin);
    const rounding=r.subtotal-raw-margin;
    if(rounding) add('rounding','단가 반올림','원 단위 단가 × 수량',rounding);

    // The order's ±20% sensitivity is shared across positive costs. Preserve
    // one-off setup, keep the rounding correction fixed, and reconcile to won.
    const delta=Math.round(r.subtotal*0.2), basis=raw+margin;
    let sum=0, last=0;
    for(const p of rows){
      if (p.id!=='rounding') sum+=p.amount;
      const end=basis?Math.round((sum/basis)*delta):0;
      p.low=p.amount-(end-last);
      p.high=p.amount+(end-last);
      last=end;
    }
    return {rows, mode, share, amount:r.subtotal, low:r.subtotal-delta, high:r.subtotal+delta};
  }
  function estimate(spec, qty) {
    const s = spec || {};
    const stock = materials.find(m => m.id === s.material);
    if (!stock) throw new RangeError('소재를 선택해 주세요.');

    const count = read(qty, '수량', 1, true, true);
    const l = read(s.length, '길이', undefined, true);
    const w = read(s.width, '폭', undefined, true);
    const h = read(s.height, '두께', undefined, true);
    const faces = read(s.faces, '세팅 면 수', 1, true, true);
    const holes = read(s.holes, '홀 개수', 0, false, true);
    const slots = read(s.slots, '장공 개수', 0, false, true);
    const pockets = read(s.pockets, '포켓 개수', 0, false, true);
    const taps = read(s.taps, '탭 개수', 0, false, true);
    const tol = read(s.tolerance, '공차', 0.1, true);
    const ra = read(s.ra, '표면 거칠기', 3.2, true);
    const hourly = read(s.hourly, '시간당 가공비', defaultHourly);
    const markup = read(s.markup, '원가 가산율', 0);
    const extra = Math.round(read(s.extra, '개당 추가비', 0));
    const custom = validateProcesses(s.customProcesses);
    let perUnit=0, perOrder=0, pendingProcesses=0;
    for(const {price,basis} of custom) {
      if(price===null) pendingProcesses++;
      else if(basis==='unit') perUnit+=price;
      else perOrder+=price;
    }

    const diameter = read(s.barDiameter, '환봉 지름', 0);
    if (diameter && (!bars[s.material] || diameter < Math.max(w,h)))
      throw new RangeError('환봉은 SUS304 또는 S45C를 선택하고 폭·높이 이상의 지름을 입력하세요.');
    const rate = diameter ? bars[s.material] : stock.rate;
    const area = diameter ? Math.PI * diameter**2 / 4 : (w + 4) * (h + 4);
    const weight = (l + 6) * area * stock.density / 1e6;
    const autoCost = Math.round((weight * rate + 2000) / 100) * 100;
    const material = Math.round(read(s.materialCost, '개당 소재비', autoCost));

    // CAM·초기 세팅 20분, 추가 방향당 15분, 전용 지그 30분. 주문당 한 번만 산입.
    const setupMin = 20 + 15 * (faces - 1) + (s.jig ? 30 : 0);
    // 첫 세팅의 최소비. 구버전 저장 내역과 사용자가 정한 직접 입력은 유지한다.
    const minimum = s.floorSetup !== false ? 20000 : 0;
    const setup = Math.round(read(s.setupCost, '셋업·지그비', Math.max(minimum, hourly * setupMin / 60)));

    // 취급·뒤집기, 외형 면적 및 형상별 가공 시간을 합산하고 난이도 계수를 적용.
    // 단차 원통 보스 1개 외곽 절삭 25분(내경 홀 별도), 교차 유로 작업 12분.
    const body=[{label:faces>1?'외형 · 재고정':'외형 가공',time:4 + 3 * (faces - 1) + (l*w + w*h + l*h) / 625}];
    const features=[
      {label:'일반 홀 '+holes+'개',time:1.5*holes},
      {label:'장공 '+slots+'개',time:3*slots},
      {label:'포켓·홈 '+pockets+'개',time:4*pockets},
      {label:'탭 '+taps+'개',time:2.5*taps},
      {label:'곡면 정삭',time:s.curved?10:0}
    ].filter(op=>op.time>0);
    if(s.boss) body.push({label:'단차 보스',time:25});
    // Keep legacy addition order, including half-tenth rounding boundaries.
    const crossTime=s.cross?12:0;
    const baseMin=features.reduce((n,p)=>n+p.time,body[0].time)+(body[1]?.time||0)+crossTime;
    if(crossTime) features.push({label:'교차 유로',time:crossTime});
    const tolFactor = tol <= 0.01 ? 1.70 : tol <= 0.02 ? 1.40 : tol <= 0.05 ? 1.15 : 1;
    const raFactor = ra <= 0.8 ? 1.40 : ra <= 1.6 ? 1.20 : 1;
    const autoMin = Math.round(baseMin * timeFactor[stock.id] * tolFactor * raFactor * 10) / 10;
    const minutes = read(s.minutes, '개당 가공 시간', autoMin);
    const machining = Math.round(hourly * minutes / 60);

    // 견적서의 원 단위 판매단가에 수량을 곱한다. 수량에 따른 자동 할인은 없다.
    const unit = Math.round((material + machining + extra + perUnit + (setup + perOrder) / count) * (1 + markup / 100));
    const subtotal = unit * count;
    const vat = s.vat ? Math.round(subtotal / 10) : 0;
    const total = subtotal + vat;
    const low = Math.round(unit * 0.8);
    const high = Math.round(unit * 1.2);
    if (!Number.isFinite(weight) || ![material, setup, machining, total, high].every(Number.isSafeInteger)) {
      throw new RangeError('계산 범위를 초과했습니다. 치수와 비용, 수량을 확인해 주세요.');
    }

    const notes = [];
    if (pendingProcesses) notes.push('단가 미입력 공정 '+pendingProcesses+'건은 견적 금액에서 제외했습니다.');
    if (diameter) notes.push('환봉은 사용 길이로 안분했습니다. 재고 길이·최소 발주량·배송비·절삭 여유를 따로 확인하세요.');
    if (diameter && diameter < Math.hypot(w,h)) notes.push('사각 단면이라면 환봉 지름이 대각선보다 작습니다. 실제 단면이 들어가는지 확인하세요.');
    if (Math.max(l,w,h) / Math.min(l,w,h) >= 12)
      notes.push('길고 얇은 형상은 클램핑 시 휨과 정삭 여유를 확인하세요.');
    if (s.curved)
      notes.push('곡면의 R값과 공구 접근 방향에 따라 정삭 시간이 달라집니다.');
    if (s.boss)
      notes.push('단차 보스의 외경과 내경 사이 동심도 공차를 확인하세요. 중심 구멍은 홀 수에 별도로 포함하세요.');
    if (s.cross)
      notes.push('교차 유로의 깊이와 교차부 버 제거 방법을 확인하세요. 세척·누설 시험이 필요하면 추가비에 반영하세요.');
    if (s.jig)
      notes.push('지그 비용은 주문당 한 번 반영됩니다. 기존 지그를 재사용한다면 셋업비를 조정하세요.');
    if (tol <= 0.02 || ra <= 0.8)
      notes.push('정밀 공차나 낮은 Ra는 연삭·검사 등 추가 공정이 필요할 수 있습니다.');
    if (faces > 6)
      notes.push('다방향 가공은 3축 장비에서 재고정과 공구 간섭을 확인하세요.');
    const result={ material, setup, machining, minutes, unit, low, high, subtotal, vat, total, weight, rate, diameter, notes, pendingProcesses };
    result.process=processPrices(s,result,count,body,features,extra,markup,setupMin,custom);
    result.estimatedProcesses=result.process.rows.filter(p=>p.estimate).length;
    result.recheckProcesses=result.process.rows.filter(p=>p.recheck).length;
    if(result.estimatedProcesses)
      notes.push('AI 추정 공정 '+result.estimatedProcesses+'건이 포함되어 있습니다. 발주 전에 업체 단가를 확인하세요.');
    if(result.recheckProcesses)
      notes.push('수량이나 사양이 달라진 AI 추정 공정 '+result.recheckProcesses+'건은 단가 재확인이 필요합니다.');
    if(!Number.isSafeInteger(result.process.high))throw new RangeError('공정별 금액 범위를 초과했습니다.');
    return result;
  }

  // 정수 임률과 단가 반올림을 실제 견적 계산식과 똑같이 적용한다.
  function calibrate(spec, qty, supply) {
    const target = read(supply, '업체 공급가액', undefined, true, true);
    const at = hourly => estimate({...spec, hourly},qty).subtotal;
    let lo=0, hi=100000000;
    if (target < at(lo) || target > at(hi) || at(lo)===at(hi))
      throw new RangeError('역산할 수 없습니다. 소재·셋업·마감비, 가산율과 가공 시간을 확인하세요.');
    while (lo<hi) {
      const mid=Math.floor((lo+hi)/2);
      if (at(mid)<target) lo=mid+1;
      else hi=mid;
    }
    const lower=Math.max(0,lo-1);
    const hourly=Math.abs(at(lower)-target)<Math.abs(at(lo)-target)?lower:lo;
    if(hourly===0 || at(hourly)===at(0))
      throw new RangeError('가공비가 반영되지 않습니다. 셋업비와 업체 견적을 확인하세요.');
    return {hourly, target, predicted:at(hourly), difference:at(hourly)-target};
  }
  root.Pricing = Object.freeze({ materials, estimate, calibrate, validateProcesses, estimateSpec, defaultHourly, bars });
})(globalThis);

