'use strict';

// Shared by the active quote, combined overview and print views. Only pricing.js
// assigns prices, including the one-time setup and rounding adjustments.
$('jumpProcess').onclick=()=>document.querySelector('.details').scrollIntoView({block:'start'});
const processColors={
 material:'#2a61db',turn:'#7256be',mill:'#169586',setup:'#eb9a37',
 extra:'#da708f',markup:'#4b739e',rounding:'#91a1b6'
};
const processName=r=>({turn:'선반',mill:'밀링 / MCT',mixed:'선반 + 밀링'})[r.process.mode];
const priceSpan=p=>p.low===p.high?won(p.amount):num(p.low)+' ~ '+won(p.high);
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
 const child=p.parts.length>1;
 const basis=child?`<details class="operations" data-process="${p.id}" ${opened.has(p.id)?'open':''}>
  <summary>세부 가공비 ${p.parts.length}건</summary>
  ${p.parts.map(op=>row(esc(op.label),won(op.amount))).join('')}
 </details>`:'';
 return `<div class="processRow" data-cost="${p.id}">
  <div class="priceLine"><strong><i style="background:${color}"></i>${p.label}</strong><b>${won(p.amount)}</b></div>
  <div class="processFacts"><small>${esc(p.detail)}</small>${range&&p.high!==p.low?`<small class="interval">${priceSpan(p)}</small>`:''}</div>
  ${basis}</div>`;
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
 $('stripe').innerHTML=rows.filter(p=>p.amount>0).map(p=>`<div style="flex:${p.amount};background:${processColors[p.id]}" title="${p.label} ${won(p.amount)}"></div>`).join('');
 const opened=new Set(Array.from($('breakdown').querySelectorAll('details[open]'),d=>d.dataset.process));
 $('breakdown').innerHTML=rows.map(p=>processRow(p,showRange,opened)).join('')+
  `<div class="netLine">${row('공급가액 · VAT 별도',won(r.subtotal))}
   ${showRange?row('예상 범위',priceSpan(r.process)):''}</div>
  ${s.vat?row('부가세 (10%)',won(r.vat))+row('합계',won(r.total)):''}
  <p class="processHint">${s.route==='auto'?'가공 방식을 확인하세요. ':''}가공비는 작업 시간 비중으로 배분합니다.${showRange?' 범위는 공급가액의 ±20% 가정입니다.':''}</p>`;
}

function processSummary(results){
 const grouped=new Map();
 for(const r of results)for(const p of r.process.rows){
  grouped.set(p.label,(grouped.get(p.label)||0)+p.amount);
 }
 return '<div class="processSummary"><h3>공정별 합계 · VAT 별도</h3>'+
  Array.from(grouped,([label,cost])=>row(label,won(cost))).join('')+'</div>';
}
function processPrint(s,r){
 const range=s.processRange;
 const tr=(name,detail,price,bounds,parts=[])=>{
  const ops=parts.length>1?'<small>'+parts.map(op=>esc(op.label)+' '+won(op.amount)).join(' · ')+'</small>':'';
  return `<tr><td>${esc(name)}</td><td>${esc(detail)}${ops}</td><td>${won(price)}</td>${range?`<td>${bounds?priceSpan(bounds):'—'}</td>`:''}</tr>`;
 };
 const data=r.process.rows.map(p=>tr(p.label,p.detail,p.amount,p.high===p.low?null:p,p.parts)).join('');
 return `<table class="processTable"><thead><tr><th>항목</th><th>세부 내용</th><th>기준 금액</th>${range?'<th>예상 범위 (±20%)</th>':''}</tr></thead>
  <tbody>${data}</tbody><tfoot>
  ${tr('공급가액',won(r.unit)+' × '+num(s.qty)+'개',r.subtotal,r.process)}
  ${s.vat?tr('부가세','10%',r.vat)+tr('합계','VAT 포함',r.total):''}
  </tfoot></table>
  <p class="processCaveat">${s.route==='auto'?'자동 구분 · ':''}가공비는 추정 시간 비중으로 배분했습니다.${range?' 범위는 VAT 별도 공급가액의 ±20% 가정입니다.':''}</p>`;
}
function groupProcessPrint(items,results){
 const pages=[];
 for(let start=0;start<items.length;start+=2){
  const entries=items.slice(start,start+2).map((job,i)=>{
   const r=results[start+i],s=job.spec;
   return `<article><h2>${start+i+1}. ${esc(job.name)}</h2>
    <p>${esc(summary(s))}　 /　${num(s.qty)}개　 /　${processName(r)}　 /　개당 ${num(r.minutes)}분</p>
    ${processPrint(s,r)}</article>`
  }).join('');
  pages.push(`<div class="processSheet"><div class="line"><h1>공정별 예상 견적</h1><b>Millnote　 /　 별첨 ${pages.length+1} ⁄ ${Math.ceil(items.length/2)}</b></div>${entries}</div>`);
 }
 return pages.join('');
}
