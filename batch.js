'use strict';
// Each drawing owns its fields. The DOM is the editor for just the active row.
let jobs=[],selected=0;
const maxJobs=20, imageBudget=android?32000000:100000000;
function makeJob(item={}){
 const job={name:'새 가공 견적',filename:'',image:'',sample:0,diagram:false,note:'',raw:'',
  status:android?'도면을 선택해 AI로 분석하거나 가공 사양을 입력하세요.':'이미지를 불러오면 이 PC에서 문자를 인식합니다.',...item};
 job.spec={...base,...item.spec,customProcesses:Pricing.validateProcesses(item.spec?.customProcesses)};
 if(item.id&&!Object.hasOwn(item.spec||{},'floorSetup'))job.spec.floorSetup=false;
 if(item.id&&job.cad)job.cadId=item.id;
 delete job.id;delete job.date;delete job.groupId;delete job.groupIndex;
 return job;
}
function load(item){loadGroup([item])}
function loadGroup(items){
 jobs=items.map(makeJob);dirty=false;focusJob(0);
}
function focusJob(index){
 if(busy||!jobs[index])return;
 selected=index;state=jobs[index];fill(state.spec);tab('spec');stage();
 const target=$('drawings').querySelector('.selected');
 if(target)$('drawings').scrollLeft=target.offsetLeft-12;
}
function estimateJob(job){
 const s=job.spec;
 if(job.invalid||!Number.isInteger(+s.qty)||+s.qty<1||+s.qty>999999)return null;
 for(const [k,d] of Object.entries(schema)){
  if(overrides.includes(k)&&s[k]==='')continue;
  if(s[k]===''||!Number.isFinite(+s[k])||+s[k]<d[2]||+s[k]>d[3]||(d[4]&&!Number.isInteger(+s[k])))return null
 }
 try{return Pricing.estimate(s,+s.qty)}catch{return null}
}
function totals(){
 const rows=jobs.map(estimateJob), missing=rows.filter(x=>!x).length;
 const net=rows.reduce((a,r)=>a+(r?.subtotal||0),0),vat=rows.reduce((a,r)=>a+(r?.vat||0),0);
 const total=net+vat,overflow=!Number.isSafeInteger(total);
 const pending=rows.reduce((a,r)=>a+(r?.pendingProcesses||0),0);
 const estimates=rows.reduce((a,r)=>a+(r?.estimatedProcesses||0),0);
 return {rows,missing,overflow,net,vat,total,pending,estimates,ok:!missing&&!overflow}
}
function refreshBatch(){
 state.spec=read();
 state.invalid=!current;
 const many=jobs.length>1,t=totals(),strip=$('drawings');
 $('batch').hidden=!many;
 $('save').disabled=$('pdf').disabled=busy||!t.ok;
 $('batchAI').disabled=busy||!jobs.some(j=>j.image);
 $('save').lastChild.textContent=many?'전체 저장':'저장';
 $('pdf').lastChild.textContent=many?'통합 견적서 PDF':'견적서 PDF';
 if(!many){strip.replaceChildren();return;}
 $('count').textContent=jobs.length+'장';
 const pos=strip.scrollLeft;
 strip.innerHTML=jobs.map((j,i)=>`<div class="drawing ${i===selected?'selected':''}">
 <button data-show="${i}" aria-pressed="${i===selected}" title="${esc(j.name)}"><span>${String(i+1).padStart(2,'0')}</span><span><strong>${esc(j.name)}</strong><small>${t.rows[i]?num(j.spec.qty)+'개 · '+won(t.rows[i].total):'사양 확인 필요'}</small></span></button>
 <button data-drop="${i}" title="품목 삭제" aria-label="${esc(j.name)} 삭제">${ic('x')}</button></div>`).join('');
 strip.scrollLeft=pos;
 $('batchStatus').textContent=t.missing?`입력 필요 ${t.missing}건 · 모든 사양을 확인한 후 합계를 표시합니다.`:t.overflow?'합계 계산 범위를 초과했습니다.':`공급가액 ${won(t.net)} · 적용 VAT ${won(t.vat)}`;
 if(t.estimates)$('batchStatus').textContent+=' · AI 추정 '+t.estimates+'건 포함';
 if(t.pending)$('batchStatus').textContent+=' · 단가 미입력 '+t.pending+'건 제외';
 $('batchTotal').textContent=t.ok?'총 '+won(t.total):'';
}
function dropJob(i){
 if(busy||!jobs[i])return;
 dialog('목록에서 삭제할까요?',`<p>${esc(jobs[i].name)} 품목만 제외합니다. 보관함에 저장한 기록은 유지됩니다.</p>`,[cancel,['삭제',()=>{
  closeDialog();jobs.splice(i,1);if(!jobs.length)return load({});
  dirty=true;focusJob(Math.min(selected-(i<selected?1:0),jobs.length-1))
 },'danger']]);
}
$('drawings').onclick=e=>{
 const btn=e.target.closest('button');if(!btn||busy)return;
 if(btn.hasAttribute('data-drop'))dropJob(+btn.dataset.drop);else focusJob(+btn.dataset.show)
};
async function inspectImage(part,reference=true){
 const {image,filename}=part,item=makeJob(part);
 if(!image){
  item.status='DWG 첨부 완료 · 직접 입력하거나 도면을 연결하세요.';
  item.note='DWG 미리보기가 없습니다. 원본에서 사양을 확인하세요.';
  return item
 }
 try{
  const result=await call('ocr',{image});
  if(reference&&result.reference){
   const p=presets[result.reference];
   return makeJob({...p,image,sample:result.reference,filename,status:'내장 예제와 일치해 저장된 예시 사양을 적용했습니다.'})
  }
  if(result.unavailable||result.reference){
   item.status='도면을 불러왔습니다. AI 분석을 선택하거나 사양을 입력하세요.';
   return item
  }
  const parsed=Extract.parse(result.text),vals=safeFields(parsed);
  Object.assign(item.spec,vals);
  item.raw=result.text;item.facts=factsText(vals);item.candidates=parsed.candidates;
  const missing=['material','length','width','height'].filter(k=>!(k in vals)).map(k=>fieldNames[k]);
  item.status=missing.length?'문자 인식 · '+missing.join(', ')+' 확인 필요. 직접 입력하거나 AI 분석을 선택하세요.':'문자 인식 완료 · 나머지 항목은 기본값입니다. 형상을 확인하세요.';
  item.note='인식한 항목 외에는 기본값입니다. 도면의 홀 개수와 셋업 방향, 공차를 확인하세요.';
 }catch(e){item.status=e.message;item.note=e.message}
 return item;
}
async function ingest(file){return importFiles([file],true)}
async function importFiles(files,reset=false){
 if(!files.length||busy)return;
 $('toast').hidden=true;
 // A clean starter example is never part of a newly imported quotation.
 const keep=reset||(jobs.length===1&&!dirty&&(state.starter||(!state.image&&!state.cad&&!current)))?[]:jobs.slice();
 const added=[],skipped=[];
 let bytes=keep.reduce((a,j)=>a+j.image.length,0);
 try{
  for(const [i,file] of files.entries()){
   const limit=maxJobs-keep.length-added.length;
   if(!limit){skipped.push('최대 20장 · 나머지 파일 '+(files.length-i)+'개 제외');break}
   lock(`파일 ${i+1} / ${files.length} · 불러오는 중`);
   try{
    await readDrawing(file,limit,false,async part=>{
     if(bytes+part.image.length>imageBudget)throw Error('도면 용량 한도 초과 · 해상도를 낮춰 주세요.');
     if(!android&&part.image)lock(`${part.filename} · 문자 인식 중`);
     const item=await inspectImage(part,!part.cad&&!part.sourcePage);
     if(item.cad&&item.image){
      item.note='DWG의 축소 미리보기입니다. 원본의 기입 치수와 대조한 후 견적을 확정하세요.';
      item.status='DWG 미리보기 · '+item.status
     }
     bytes+=item.image.length;added.push(item)
    },skipped)
   }catch(e){skipped.push(file.name+' · '+e.message)}
  }
 }finally{lock('')}
 if(added.length){
  jobs=[...keep,...added];dirty=true;focusJob(keep.length)
 }
 if(skipped.length)dialog(`${added.length}장 추가 · 일부 파일 제외`,`<div class="box">${esc(skipped.join('\n'))}</div>`);
}
$('file').onchange=()=>{const files=Array.from($('file').files);$('file').value='';return importFiles(files)};
$('upload').onclick=$('empty').onclick=$('addDrawing').onclick=()=>$('file').click();
document.addEventListener('paste',e=>{
 if(!$('modal').open&&e.clipboardData.files.length){e.preventDefault();importFiles(Array.from(e.clipboardData.files))}
});
document.addEventListener('dragover',e=>{e.preventDefault();if(!$('modal').open&&!busy&&e.dataTransfer.types.includes('Files'))$('drag').hidden=false});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drag').hidden=true});
document.addEventListener('drop',e=>{e.preventDefault();$('drag').hidden=true;if(!$('modal').open)importFiles(Array.from(e.dataTransfer.files))});

async function batchVision(){
 if(busy)return;
 const choices=jobs.map((j,i)=>j.image?`<label class="check"><input type="checkbox" data-vision="${i}" checked>${i+1}. ${esc(j.filename||j.name)}</label>`:'').join('');
 dialog('도면 일괄 분석',`<p><b>Gemini Helium · 추론 중간</b><br>${modelNotice} 선택한 도면마다 관리자 크레딧으로 유료 분석을 1회씩 요청합니다.</p>${choices}<p>각 결과를 검토하고 적용하세요. 닫기나 취소를 누르면 남은 요청을 중단합니다.</p>`,
 [cancel,['선택 도면 전송',async()=>{
  const indices=Array.from(document.querySelectorAll('[data-vision]:checked'),el=>+el.dataset.vision);
  if(!indices.length)throw Error('분석할 도면을 선택하세요.');
  closeDialog();await runBatch(indices)
 },'primary']])
}
async function runBatch(indices){
 let processed=0;
 for(const index of indices){
  focusJob(index);lock(`AI 분석 ${processed+1} / ${indices.length} · ${state.name}`);
  let result;
  try{result=await analyzeDrawing(state.image)}
  catch(e){toast(`${state.name} · ${e.message} 남은 분석을 중단했습니다.`);return}
  finally{lock('')}
  const advance=await new Promise(resolve=>{
   review(result,` (${processed+1}/${indices.length})`);
   const modal=$('modal'),actions=$('modalActions');
   let next=false;
   const apply=actions.querySelector('.primary');
   if(apply)apply.addEventListener('click',()=>{if(!modal.open)next=true});
   const skip=document.createElement('button');skip.textContent='건너뛰기';
   skip.onclick=()=>{next=true;closeDialog()};actions.prepend(skip);
   const onClose=()=>{if(modal.open)return;modal.removeEventListener('close',onClose);resolve(next)};
   modal.addEventListener('close',onClose);
  });
  if(!advance)return;
  processed++;
 }
 toast('선택한 도면의 검토를 마쳤습니다.')
}
$('batchAI').onclick=batchVision;

$('batchDetails').onclick=()=>{
 const t=totals();
 dialog('품목별 견적',jobs.map((j,i)=>{
  const r=t.rows[i];
  return `<button class="sample detailRow" data-row="${i}"><b>${i+1}. ${esc(j.name)}</b>
  <small>${r?esc(summary(j.spec))+'<br>'+num(j.spec.qty)+'개 × '+won(r.unit)+(j.spec.vat?' + VAT '+won(r.vat):' · VAT 별도'):'사양 확인 필요'}</small>
  <strong>${r?won(r.total):'입력하러 가기'}</strong></button>`
 }).join('')+(t.ok?`<div class="box">공급가액 ${won(t.net)} · 적용 VAT ${won(t.vat)}<br><b>총 ${won(t.total)}</b></div>${processSummary(t.rows)}`:'<p>모든 품목의 사양과 합계 범위를 확인하세요.</p>'));
 document.querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>{closeDialog();focusJob(+b.dataset.row)})
};
$('save').onclick=async()=>{
 const t=totals();if(!t.ok||busy)return;
 const ids=[],groupId=jobs.length>1?Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'):'';
 lock('저장 중');
 try{
  for(const [i,j] of jobs.entries()){
   const {cadFile,cadId,...fields}=j;
   const item={...fields,starter:false,groupId,groupIndex:i,summary:summary(j.spec)+' · '+num(j.spec.qty)+'개 · '+won(t.rows[i].total)+(t.rows[i].estimatedProcesses?' · AI 추정 포함':'')+(t.rows[i].pendingProcesses?' · 미입력 공정 제외':'')};
   const id=await call('save',{item});ids.push(id);
   if(j.cad)await saveDrawing(j,id)
  }
  jobs.forEach((j,i)=>{if(j.cad)j.cadId=ids[i]});showCad();
  state.starter=false;dirty=false;toast('보관함에 '+jobs.length+'개 품목을 저장했습니다.')
 }catch(e){
  const rollback=await Promise.allSettled(ids.map(id=>call('delete',{id})));
  if(rollback.some(x=>x.status==='rejected'))throw Error('일부 품목만 저장되었습니다. 보관함을 확인하세요.');
  throw e
 }finally{lock('')}
};
function groupHistory(list){
 const groups=new Map();
 for(const row of list){
  const key=row.groupId?'group-'+row.groupId:'item-'+row.id;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row)
 }
 return Array.from(groups.values(),group=>group.sort((a,b)=>a.groupIndex-b.groupIndex))
}
async function restore(group){
 if(busy)return;
 lock('불러오는 중');
 const items=[];
 try{for(const row of group)items.push(await call('get',{id:row.id}))}
 finally{lock('')}
 loadGroup(items)
}
async function history(){
 const groups=groupHistory(await call('list'));
 dialog('견적 보관함',groups.length?'<p>이 기기에 저장된 견적입니다. 저장할 때마다 새 항목을 만듭니다.</p>'+groups.map(([it,...rest],i)=>
  `<div class="item"><button id="open${i}">${esc(it.name)}${rest.length?' 외 '+rest.length+'건':''}<small>${rest.length?'도면 '+(rest.length+1)+'장 · 통합 견적':esc(it.summary)}<br>${esc(it.date)}</small></button><button class="subtle danger" id="remove${i}">삭제</button></div>`).join(''):'<p>저장한 견적이 없습니다. 견적 작성 후 저장을 눌러 주세요.</p>');
 groups.forEach((group,i)=>{
  $('open'+i).onclick=()=>replace(()=>restore(group));
  $('remove'+i).onclick=()=>dialog('보관함에서 삭제할까요?',`<p>${esc(group[0].name)} · ${esc(group[0].date)}<br>품목 ${group.length}건과 첨부 이미지 및 DWG 원본이 삭제됩니다. 복구할 수 없습니다.</p>`,[['취소',history],['삭제',async()=>{
   for(const {id} of group){
    await call('delete',{id});
    for(const job of jobs)if(job.cadId===id){
     delete job.cadId;
     if(!job.cadFile){
      delete job.cad;job.status='보관한 DWG 원본이 삭제되어 사양과 미리보기만 남았습니다.'
     }
    }
   }
   stage(false);await history()
  },'danger']])
 })
}
$('historyBtn').onclick=history;
function prepareGroupPrint(t){
 $('print').classList.remove('compactPrint');
 const perPage=7,pages=Math.ceil(jobs.length/perPage),date=new Date().toLocaleDateString('ko-KR');
 $('print').innerHTML=Array.from({length:pages},(_,page)=>{
  const start=page*perPage,group=jobs.slice(start,start+perPage);
  return `<div class="printSheet"><div class="line"><h1>통합 가공 견적서</h1><b>Millnote　 /　 ${date}</b></div>
   <p>공정별 내역 별첨　 /　 총 ${jobs.length}개 품목　 /　 금액 단위 원　 /　 ${page+1} ⁄ ${pages}</p>
   <table><thead><tr><th>품목 · 외형 치수</th><th>수량</th><th>단가</th><th>공급가액</th><th>VAT</th><th>합계</th></tr></thead><tbody>${group.map((j,i)=>{
    const s=j.spec,r=t.rows[start+i];
    return `<tr><td><b>${start+i+1}. ${esc(j.name)}</b><br>${esc(summary(s))}</td><td>${num(s.qty)}</td><td>${num(r.unit)}</td><td>${num(r.subtotal)}</td><td>${s.vat?num(r.vat):'별도'}</td><td><b>${num(r.total)}</b></td></tr>`
   }).join('')}</tbody></table>
   ${page+1===pages?`<div class="bill"><p>공급가액　${won(t.net)}</p><p>적용 VAT　${won(t.vat)}</p><div class="box">전체 합계　 ${won(t.total)} ${t.estimates?'<small> · AI 추정 '+t.estimates+'건 포함</small>':''}${t.pending?'<small> · 단가 미입력 '+t.pending+'건 제외</small>':''}</div></div>`:''}
   <p class="foot">품목마다 셋업비를 적용했습니다. VAT 별도 품목은 부가세를 더하지 않았습니다.<br>입력 사양과 가정 단가에 따른 참고 견적입니다. 발주 전 도면, 공차, 소재 수급과 작업 시간을 확인하세요.</p>
  </div>`
 }).join('')+groupProcessPrint(jobs,t.rows)
}
$('pdf').onclick=pdf;
