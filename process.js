'use strict';

// Shared by the active quote, combined overview and print views. Only pricing.js
// assigns prices, including the one-time setup and rounding adjustments.
$('jumpProcess').onclick=()=>document.querySelector('.details').scrollIntoView({block:'start'});
const processColors={
 material:'#2a61db',turn:'#7256be',mill:'#169586',setup:'#eb9a37',
 extra:'#da708f',custom:'#217d97',markup:'#4b739e',rounding:'#91a1b6'
};
const processName=r=>({turn:'선반',mill:'밀링 / MCT',mixed:'선반 + 밀링'})[r.process.mode];
const priceSpan=p=>p.low===p.high?won(p.amount):num(p.low)+' ~ '+won(p.high);
const pendingNote=n=>n?'단가 미입력 공정 '+num(n)+'건은 금액에서 제외했습니다. ':'';
// Keep URLs and free-form explanations in the editor. Only the host name
// and the original estimate context belong on the quote.
function estimateInfo(p){
 const {source,date,qty,searched}=p.estimate;
 const domain=source?new URL(source).hostname:(searched?'출처 미확인':'웹 검색 없음');
 const basis=qty===null?'수량 미지정':num(qty)+'개 기준';
 return 'AI 추정 · '+date+' · '+basis+' · '+domain+(p.specChanged?' · 사양 변경, 단가 재확인 필요':p.recheck?' · 수량 변경, 단가 재확인 필요':'');
}
function estimateLabel(p){
 return p.estimate?`<small class="estimateInfo${p.recheck?' recheck':''}">${esc(estimateInfo(p))}</small>`:'';
}
function updateProcessOptions(s){
 const mixed=s.route==='mixed';
 $('shareLabel').hidden=!mixed;
 $('turnShare').disabled=busy||!mixed;
 $('turnLabel').hidden=s.route==='mill';
 $('millLabel').hidden=s.route==='turn';
 $('route').options[0].textContent='자동 구분';
 $('processOptions').querySelector('summary').textContent='공정 세부 설정';
}
function processRow(p,range,opened){
 const color=processColors[p.id];
 const edit=p.id==='custom'?`<button type="button" data-custom-edit="${p.customIndex}" aria-label="${esc(p.label)} ${p.pending?'단가 입력':'수정'}">${p.pending?'단가 입력':'수정'}</button>`:'';
 const child=p.parts.length>1;
 const basis=child?`<details class="operations" data-process="${p.id}" ${opened.has(p.id)?'open':''}>
  <summary>세부 가공비 ${p.parts.length}건</summary>
  ${p.parts.map(op=>row(esc(op.label),won(op.amount))).join('')}
 </details>`:'';
 return `<div class="processRow" data-cost="${p.id}">
  <div class="priceLine"><strong><i style="background:${color}"></i>${esc(p.label)}</strong><b>${p.pending?'단가 미입력':won(p.amount)}</b></div>
  <div class="processFacts"><small>${esc(p.detail)}</small>${range&&p.high!==p.low?`<small class="interval">${priceSpan(p)}</small>`:''}${edit}</div>
  ${estimateLabel(p)}${basis}</div>`;
}
function showProcesses(s,r){
 const {rows,mode,share}=r.process;
 const showRange=s.processRange;
 $('duration').textContent=`${num(s.qty)}개 · 개당 ${num(r.minutes)}분`;
 if(s.route==='auto') $('route').options[0].textContent='자동 · '+processName(r);
 $('turnLabel').hidden=mode==='mill';
 $('millLabel').hidden=mode==='turn';
 if(mode==='mixed'){
  const turning=Math.round(share*1000)/1000;
  $('processOptions').querySelector('summary').textContent=`공정 세부 설정 · 선반 ${num(turning)}% / 밀링 ${num(100-turning)}%`;

 }
 $('stripe').innerHTML=rows.filter(p=>p.amount>0).map(p=>`<div style="flex:${p.amount};background:${processColors[p.id]}" title="${esc(p.label)} ${won(p.amount)}"></div>`).join('');
 const opened=new Set(Array.from($('breakdown').querySelectorAll('details[open]'),d=>d.dataset.process));
 $('breakdown').innerHTML=rows.map(p=>processRow(p,showRange,opened)).join('')+
  `<div class="netLine">${row('공급가액 · VAT 별도',won(r.subtotal))}
   ${showRange?row('예상 범위',priceSpan(r.process)):''}</div>
  ${s.vat?row('부가세 (10%)',won(r.vat))+row('합계',won(r.total)):''}
  <p class="processHint">${pendingNote(r.pendingProcesses)}${s.route==='auto'?'가공 방식을 확인하세요. ':''}선반과 밀링 비용은 작업 시간 비중으로 배분합니다.${showRange?' 범위는 공급가액의 ±20% 가정입니다.':''}</p>`;
}

function processSummary(results){
 const grouped=new Map();
 let pending=0;
 for(const [i,r] of results.entries())for(const p of r.process.rows){
  const custom=p.id==='custom';
  const key=custom?'custom:'+p.label.replaceAll(' ','').toLowerCase():p.id;
  if(!grouped.has(key))grouped.set(key,{label:(custom?'추가 · ':'')+p.label,amount:0,priced:0,pending:0,estimates:[]});
  const g=grouped.get(key);
  if(p.estimate)g.estimates.push('품목 '+(i+1)+' · '+p.detail+' · '+won(p.amount)+' · '+estimateInfo(p));
  if(p.pending){g.pending++;pending++}
  else{g.amount+=p.amount;g.priced++}
 }
 return '<div class="processSummary"><h3>공정별 합계 · VAT 별도</h3>'+
  Array.from(grouped.values(),g=>row(esc(g.label)+(g.priced&&g.pending?' · 미입력 '+g.pending+'건 제외':''),g.priced?won(g.amount):'단가 미입력')+
   g.estimates.map(info=>'<small class="estimateInfo">'+esc(info)+'</small>').join('')).join('')+
  (pending?'<p>'+pendingNote(pending)+'</p>':'')+'</div>';
}
function processPrint(s,r){
 const range=s.processRange;
 const tr=(name,detail,price,bounds,parts=[],item)=>{
  const ops=parts.length>1?'<small>'+parts.map(op=>esc(op.label)+' '+won(op.amount)).join(' · ')+'</small>':'';
  return `<tr><td>${esc(name)}</td><td>${esc(detail)}${ops}${item?estimateLabel(item):''}</td><td>${price===null?'단가 미입력':won(price)}</td>${range?`<td>${bounds?priceSpan(bounds):'—'}</td>`:''}</tr>`;
 };
 const data=r.process.rows.map(p=>tr(p.label,p.detail,p.pending?null:p.amount,p.high===p.low?null:p,p.parts,p)).join('');
 const custom=r.process.rows.some(p=>p.id==='custom');
 return `<table class="processTable${custom?' withCustom':''}"><thead><tr><th>항목</th><th>세부 내용</th><th>기준 금액</th>${range?'<th>예상 범위 (±20%)</th>':''}</tr></thead>
  <tbody>${data}</tbody><tfoot>
  ${tr('공급가액',won(r.unit)+' × '+num(s.qty)+'개',r.subtotal,r.process)}
  ${s.vat?tr('부가세','10%',r.vat)+tr('합계','VAT 포함',r.total):''}
  </tfoot></table>
  <p class="processCaveat">${pendingNote(r.pendingProcesses)}${s.route==='auto'?'자동 구분 · ':''}선반과 밀링 비용은 추정 시간 비중으로 배분했습니다.${range?' 범위는 VAT 별도 공급가액의 ±20% 가정입니다.':''}</p>`;
}
function groupProcessPrint(items,results){
 const pages=[];
 // Larger process tables need a dedicated sheet. Preserve the two-up
 // layout of the original quotation when neither drawing has extra rows.
 const extended=i=>results[i].process.rows.some(p=>p.id==='custom');
 for(let start=0;start<items.length;){
  const count=start+1<items.length&&!extended(start)&&!extended(start+1)?2:1;
  const entries=items.slice(start,start+count).map((job,i)=>{
   const r=results[start+i],s=job.spec;
   return `<article><h2>${start+i+1}. ${esc(job.name)}</h2>
    <p>${esc(summary(s))}　 /　${num(s.qty)}개　 /　${processName(r)}　 /　개당 ${num(r.minutes)}분</p>
    ${processPrint(s,r)}</article>`
  }).join('');
  pages.push(entries);
  start+=count;
 }
 return pages.map((entries,i)=>`<div class="processSheet"><div class="line"><h1>공정별 예상 견적</h1><b>Millnote　 /　 별첨 ${i+1} ⁄ ${pages.length}</b></div>${entries}</div>`).join('');
}
