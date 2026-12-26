'use strict';
// Render one PDF page at a time. Original documents stay local.
const documentLimit=android?12:16;
const rasterTypes='image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp,.bmp';
const pdfTypes='application/pdf,.pdf';
const cadTypes='.dwg,application/acad,application/dwg,application/x-dwg,application/vnd.dwg,image/vnd.dwg,image/x-dwg';
$('file').accept=[rasterTypes,pdfTypes,cadTypes].join(',');
$('companion').accept=[rasterTypes,pdfTypes].join(',');
$('fileLimit').textContent=`PDF · DWG ${documentLimit} MB　/　이미지 20 MB`;
const baseName=file=>file.name.replace(/\.[^.]+$/,'').slice(0,50)||'새 견적';
const encoded=async file=>(await rawData(file)).split(',')[1];
async function fileKind(file){
 const ext=file.name.toLowerCase().split('.').pop(),type=file.type.toLowerCase();
 if(ext==='dwg')return 'dwg';
 if(ext==='pdf')return 'pdf';
 if(['png','jpg','jpeg','webp','bmp'].includes(ext))return 'image';
 if(type==='application/pdf'||type==='application/x-pdf')return 'pdf';
 if(/dwg|autocad|\/acad$/.test(type))return 'dwg';
 if(/^image\/(png|jpeg|webp|bmp|x-ms-bmp)$/i.test(type))return 'image';
 if(!type||type==='application/octet-stream'){
  const stamp=String.fromCharCode(...new Uint8Array(await file.slice(0,6).arrayBuffer()));
  if(stamp.startsWith('%PDF-'))return 'pdf';
  if(/^AC10\d\d$/.test(stamp))return 'dwg'
 }
 throw Error('PDF, DWG 또는 PNG·JPG·WEBP·BMP 이미지를 선택하세요.')
}
function checkFileSize(file,kind){
 const limit=kind==='image'?20:documentLimit;
 if(!file.size)throw Error('빈 파일입니다.');
 if(file.size>limit*1024*1024)throw Error(`파일당 ${limit} MB 한도를 초과했습니다.`)
}
function pageNumbers(text,count,limit){
 const pages=new Set();
 if(!text.trim()||text.length>240)throw Error('가져올 페이지 번호를 입력하세요.');
 for(const part of text.split(/[,，]/)){
  const m=/^\s*(\d+)\s*(?:[-–~]\s*(\d+)\s*)?$/.exec(part);
  if(!m)throw Error('쉼표나 범위로 입력하세요. 예) 1, 3-5');
  const lo=Number(m[1]),hi=m[2]?Number(m[2]):lo;
  if(lo<1||hi<lo||hi>count)throw Error(`1~${count} 사이의 페이지를 작은 번호부터 입력하세요.`);
  for(let n=lo;n<=hi;n++){
   pages.add(n-1);
   if(pages.size>limit)throw Error(`지금은 최대 ${limit}쪽까지 선택할 수 있습니다.`)
  }
 }
 return [...pages].sort((a,b)=>a-b)
}
function choosePages(file,count,limit,link){
 if(count===1)return Promise.resolve([0]);
 return new Promise(resolve=>{
  let result=[],active=1,inFlight=Promise.resolve(),closed=false;
  const modal=$('modal');
  const last=Math.min(count,limit),initial=last===1?'1':'1-'+last;
  dialog(link?'연결할 PDF 페이지':'PDF 페이지 선택',`<div class="pageName">${esc(file.name)}</div>
  <div class="pdfFrame"><img id="pdfThumb" hidden alt="PDF 페이지 미리보기"><span id="pdfHint">미리보기 준비 중…</span></div>
  <div class="pdfNav"><button id="pdfPrev" aria-label="이전 페이지">‹</button>
   <input id="pdfCursor" type="number" aria-label="미리볼 페이지" value="1" min="1" max="${count}"> / ${num(count)}쪽
   <button id="pdfNext" aria-label="다음 페이지">›</button></div>
  <div class="pageSelection" ${link?'hidden':''}>
   <div><b>가져올 페이지</b><button id="pdfOnly">현재 쪽만</button><button id="pdfAll">${count<=limit?'전체':'처음 '+limit+'쪽'}</button></div>
   <input id="pageRange" value="${initial}" maxlength="240" placeholder="1, 3-5" aria-label="가져올 페이지 범위">
   <small>예) 1, 3-5　·　한 쪽당 한 품목, 최대 ${limit}쪽까지 선택하세요.</small>
  </div>${link?'<p>현재 페이지를 DWG 품목의 미리보기로 연결합니다. 기존 사양은 유지됩니다.</p>':''}`,
  [['건너뛰기',closeDialog],[link?'이 페이지 연결':'선택한 쪽 추가',()=>{
   result=link?[active-1]:pageNumbers($('pageRange').value,count,limit);closeDialog()
  },'primary']]);
  modal.scrollTop=0;
  const apply=$('modalActions').lastChild;
  function verify(){
   if(link)return;
   const error=$('modalContent').querySelector('.err');if(error)error.remove();
   try{const n=pageNumbers($('pageRange').value,count,limit).length;apply.textContent=n+'쪽 추가';apply.disabled=false}
   catch(e){apply.textContent='선택한 쪽 추가';apply.disabled=true;fail(e)}
  }
  function show(n){
   active=Number.isInteger(n)&&n>=1&&n<=count?n:active;
   $('pdfCursor').value=active;
   $('pdfPrev').disabled=active===1;$('pdfNext').disabled=active===count;
   const page=active-1,thumb=$('pdfThumb'),hint=$('pdfHint');
   thumb.hidden=true;hint.textContent='미리보기 준비 중…';hint.hidden=false;
   inFlight=inFlight.then(async()=>{
    if(closed||active!==page+1)return;
    try{
     const data=await call('pdfImportPage',{page,preview:true});
     if(closed||active!==page+1)return;
     thumb.src=data.image;thumb.hidden=false;hint.hidden=true
    }catch{if(!closed&&active===page+1)hint.textContent='이 쪽의 미리보기를 열지 못했습니다.'}
   })
  }
  $('pdfCursor').onchange=e=>show(+e.target.value);
  $('pdfCursor').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
  $('pdfPrev').onclick=()=>show(active-1);$('pdfNext').onclick=()=>show(active+1);
  $('pdfOnly').onclick=()=>{$('pageRange').value=active;verify()};
  $('pdfAll').onclick=()=>{$('pageRange').value=initial;verify()};
  $('pageRange').oninput=verify;
  const onClose=()=>{
   if(modal.open)return;
   closed=true;modal.removeEventListener('close',onClose);
   inFlight.then(()=>resolve(result))
  };
  modal.addEventListener('close',onClose);show(1);verify()
 })
}
async function readPdf(file,limit,link,accept,skipped){
 try{
  const {pages}=await call('pdfImportOpen',{data:await encoded(file)});
  if(!Number.isSafeInteger(pages)||pages<1)throw Error('PDF 페이지를 확인할 수 없습니다.');
  const selectedPages=await choosePages(file,pages,limit,link);
  for(const page of selectedPages){
   const filename=`${file.name} · ${page+1}쪽`;
   const name=pages===1?baseName(file):`${baseName(file).slice(0,38)} · ${page+1}쪽`;
   lock(`PDF ${page+1} / ${pages}쪽 · 도면 변환 중`);
   try{
    const {image}=await call('pdfImportPage',{page});
    if(!/^data:image\/(png|jpeg);base64,/.test(image))throw Error('페이지를 표시할 수 없습니다.');
    await accept({image,filename,name,sourcePage:page+1,sourcePages:pages})
   }catch(e){skipped.push(filename+' · '+e.message)}
  }
 }finally{await call('pdfImportClose')}
}
async function readCad(file){
 const data=new Uint8Array(await file.arrayBuffer()),thumb=Dwg.preview(data);
 const cad={version:String.fromCharCode(...data.subarray(0,6)),bytes:file.size};
 const entry={filename:file.name,name:baseName(file),cad,cadFile:file,image:''};
 if(thumb){
  try{
   const source=await rawData(new Blob([thumb.bytes],{type:thumb.mime}));
   entry.image=await normalize(source);
   cad.preview=thumb.width+' × '+thumb.height
  }catch{ /* Valid CAD with an undecodable preview still supports manual entry. */ }
 }
 return entry
}
async function readDrawing(file,limit,link,accept,skipped){
 const kind=await fileKind(file);
 checkFileSize(file,kind);
 if(kind==='pdf')return readPdf(file,limit,link,accept,skipped);
 if(kind==='dwg'){
  if(link)throw Error('연결할 PDF 또는 이미지를 선택하세요.');
  return accept(await readCad(file))
 }
 const image=await normalize(await rawData(file));
 return accept({image,filename:file.name,name:baseName(file)})
}

function showCad(){
 $('cadTools').hidden=!state.cad;
 $('noThumb').hidden=!state.cad||!!state.image;
 if(!state.cad)return;
 const cad=state.cad;
 $('cadInfo').textContent=cad.linked?'연결 도면 · '+cad.linked:
  cad.preview?'DWG 내장 미리보기 · '+cad.preview+' px':'DWG · '+cad.version;
 $('cadExport').hidden=!state.cadId;
 $('cadLink').textContent=cad.linked?'연결 변경':'PDF·이미지 연결';
 $('cadWarn').textContent=cad.linked?'연결한 도면의 사양과 입력값을 대조하세요.':
  'CAD 형상과 치수를 직접 판독하지 않습니다. 치수가 흐리면 PDF를 연결하세요.'
}
$('cadLink').onclick=()=>{if(!busy&&state.cad)$('companion').click()};
$('companion').onchange=()=>{
 const file=$('companion').files[0];$('companion').value='';
 if(file)return linkCad(file)
};
async function linkCad(file){
 if(busy||!state.cad)return;
 const skipped=[];
 lock('도면 연결 중');
 try{
  await readDrawing(file,1,true,async part=>{
   if(jobs.reduce((n,j)=>n+(j===state?part.image:j.image).length,0)>imageBudget)throw Error('도면 용량 한도를 초과했습니다.');
   const result=await inspectImage(part,false);
   // Linking an updated print must never override entered specifications.
   state.rotation=0;state.image=part.image;state.cad.linked=part.filename;
   state.facts=result.facts;state.raw=result.raw;state.candidates=result.candidates;
   const fields=['material','length','width','height'].filter(k=>state.spec[k]===''&&result.spec[k]!=='');
   fill(Object.fromEntries(fields.map(k=>[k,result.spec[k]])));
   state.status=fields.length?'도면 연결 완료 · 빈 항목 '+fields.length+'개를 인식했습니다. 치수와 재질을 확인하세요.':'도면 연결 완료 · 사양을 직접 확인하거나 AI로 분석하세요.';
   state.note='연결 도면을 기준으로 치수와 가공 형상을 확인하세요.';
   dirty=true;stage()
  },skipped);
  if(skipped.length)throw Error(skipped.join('\n'))
 }finally{lock('')}
}
$('cadExport').onclick=async()=>{
 if(busy||!state.cadId)return;
 lock('DWG 원본 내보내기');
 try{if(await call('cadExport',{id:state.cadId}))toast('DWG 원본을 저장했습니다.')}
 finally{lock('')}
};
async function saveDrawing(job,id){
 if(job.cadId)await call('cadAttach',{id,fromId:job.cadId});
 else if(job.cadFile)await call('cadAttach',{id,data:await encoded(job.cadFile)});
 else throw Error('DWG 원본을 찾지 못했습니다. 원본을 다시 추가하세요.')
}
