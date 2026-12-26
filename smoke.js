(async()=>{
 await accessReady;
 const results=[];
 const assert=(test,msg)=>{results.push((test?'PASS ':'FAIL ')+msg);if(!test)throw new Error(msg)};
 try{
 await call('capture',{name:'main'});
 assert(current.r.total===405750 && current.r.unit===40575,'1st example');
 const savedBridge=call;
 try{
  let sent=[];
  call=async(action,args)=>{
   if(action==='researchPrice'){
    sent.push(args);
    return {action:'estimate',name:'원통연마',basis:'unit',price:11500,reply:'준비 시간 배분 가정',source:'',searched:true};
   }
   if(action!=='processChat')return savedBridge(action,args);
   sent.push(args);
   return {action:'add',name:'도금',basis:'unit',price:1000,reply:''};
  };
  $('chatOpen').click();
  const free=text=>{$('chatInput').value=text;$('chatSend').click()};
  free('열처리 추가해 줘');
  assert(current.r.pendingProcesses===1&&current.r.total===405750,'pending cost excluded');
  free('개당 3천 원');
  assert(current.r.pendingProcesses===0&&current.r.total===435750,'chat price follow-up');
  free('검사 전체 2만원 추가');
  free('검사 전체 2만원 추가');
  assert(current.r.total===455750&&sent.length===0,'one charge per line, no duplicate or provider call');
  preparePrint();
  assert($('print').textContent.includes('열처리')&&$('print').textContent.includes('455,750원'),'chat costs in print');
  $('print').replaceChildren();
  $('chatUndo').click();
  assert(current.r.total===435750,'chat undo');
  const message='도금 공정을 개당 1000원으로 추가해 줘';
  $('chatInput').value=message;$('chatAI').click();
  await new Promise(done=>setTimeout(done,10));
  assert(JSON.stringify(sent)===JSON.stringify([{message}])&&current.r.total===445750,'explicit AI button sends current text only');
  const lookup='너가 원통연마 단가 알아내서 입력해줘';
  free(lookup);
  assert(sent.length===1&&$('chatInput').value===lookup,'free lookup does not call a provider');
  const research=async text=>{
   $('chatInput').value=text;$('chatAI').click();
   await new Promise(done=>setTimeout(done,10));
  };
  await research(lookup);
  assert(sent[1].research.qty===10&&Object.keys(sent[1].research).length===8&&
   !sent[1].research.image&&current.r.total===560750&&current.r.estimatedProcesses===1,'estimated price applied to quantity');
  const amended=Pricing.estimate({...read(),length:140},10);
  assert(amended.recheckProcesses===1,'changed specs flag an estimate for review');
  $('chatUndo').click();
  await research('원통연마 얼마야?');
  assert(current.r.total===445750&&$('chatChoices').querySelector('.primary'),'price question previews without changing the quote');
  $('chatChoices').querySelector('.primary').click();
  assert(current.r.total===560750&&$('unit').textContent.includes('AI 추정'),'preview can be applied once');
 }finally{call=savedBridge;closeDialog();preset(1)}
 assert($('breakdown').innerText.includes('311,460원') && $('breakdown').querySelectorAll('.operations .line').length===5,'MCT breakdown with individual operations');
 await pdf();
 await preset(3);
 assert(current.r.total===132500 && state.image.startsWith('data:image/png;'),'shaft demo and raster');
 assert($('breakdown').innerText.includes('52,500원')&&$('breakdown').innerText.includes('42,500원'),'turn and mill assigned once');
 preparePrint();
 assert($('print').querySelectorAll('.processTable tbody tr').length===4 && $('print').textContent.includes('키홈')&&$('print').textContent.includes('106,000 ~ 159,000원'),'shaft process print');
 $('print').replaceChildren();
 fill({turnShare:'100'});change();
 assert(!current&&$('save').disabled&&$('pdf').disabled,'invalid split blocks output');
 fill({turnShare:'60',turnText:'선반 <b>검사</b>',processRange:false});change();
 assert($('breakdown').textContent.includes('<b>검사</b>')&&!$('breakdown').querySelector('.interval'),'escape process title and hide ranges');
 await $('save').onclick();
 const processItem=(await call('list')).find(it=>it.name===presets[3].name);
 load({});await restore([processItem]);
 assert(read().turnShare==='60'&&read().route==='mixed'&&current.r.process.rows[1].amount===57000,'process history');
 await call('delete',{id:processItem.id});
 preset(1);
 $('costTab').click();$('calibrate').click();$('vendorNet').value='460000';$('vendorNet').oninput();
 assert(!$('modalActions').lastChild.disabled,'net calibration preview');$('modalActions').lastChild.click();
 assert(Math.abs(current.r.subtotal-460000)<=10,'calibration applied');
 $('resetRates').click();assert(current.r.subtotal===405750,'reset');$('specTab').click();$('toast').hidden=true;
 $('range').click();assert($('tierRows').innerText.includes('32,460~48,690원'),'sensitivity view');
$('range').click();
await settings();
const status=await call('status');
assert(status.ready&&status.model==='google/gemini-helium'&&status.reasoning_effort==='medium','Helium with medium reasoning');
assert($('sendNotice').textContent.includes('추론 중간')&&$('sendNotice').textContent.includes('유료')&&$('modalContent').textContent.includes('유료 분석을 1회'),'paid notices on editor and probe');
assert(!$('modelMode')&&!$('token')&&$('modalContent').textContent.includes(visionModel),'no model or provider key input');
$('toast').hidden=true;await call('capture',{name:'helium'});
closeDialog();
let refused=false;try{await call('config',{model:'openrouter/free'})}catch(e){refused=true}
assert(refused&&(await call('status')).model===visionModel,'client cannot switch model');
 await $('save').onclick();const list=await call('list');
 assert(list.length>0,'history');
 load(await call('get',{id:list[0].id}));assert(state.image===examples[1] && current.q===10,'restore');
 await call('delete',{id:list[0].id});
 preset(2);$('toast').hidden=true;await call('capture',{name:'second'});
 assert(current.r.total===135159,'2nd example');
 await call('capture',{name:'small'});
 for(const i of [1,2]){
 const a=await call('ocr',{image:examples[i]});assert(a.reference===i,'reference '+i)
 }
 $('vat').click();assert(current.r.total===148675,'VAT');
 setQty(0);assert(current.q===1,'qty');
 const original=await call('testimage',{name:'demo'});
 const bytes=Uint8Array.from(atob(original.split(',')[1]),c=>c.charCodeAt(0));
 await ingest(new File([bytes],'OCR-test.png',{type:'image/png'}));
 await call('capture',{name:'ocr'});
 assert(read().material==='SUS304' && read().length==120 && read().width==12 && read().height==8 && !read().boss,'new actual file OCR, no leak of features');
 review({material:'SM45C',length:65,width:40,height:55,faces:4,boss:true,cross:true,holes:1,taps:3,extra:555,slots:-3,note:'<div>test</div>'});
 $('modalActions').lastChild.click();
 assert(read().material==='SM45C' && read().extra==0 && read().slots>=0 && read().cross,'AI review allowlist');

 // Scanned round part with no material and a missing transverse dimension.
 load({filename:'D150x42L.pdf · 1쪽',sourcePages:1,image:original});
 assert(!current&&!$('quotePreview').hidden&&$('save').disabled&&$('pdf').disabled,'round stock previews never qualify as a quote');
 $('rotate').click();
 assert(state.image===original&&state.rotation===90,'quarter turn preserves the original scan');
 review({length:42,width:150,slots:1,faces:3,material:'unknown'});
 assert($('reviewPrice').textContent.includes('재질')&&$('reviewPrice').textContent.includes('S45C'),'review distinguishes assumptions from extracted facts');
 $('modalActions').lastChild.click();
 assert(!current&&!totals().ok&&!read().height&&!read().material,'no automatic grade or height');
 $('completeSpec').click();
 assert($('draft_height').value==='150'&&!$('draft_material').value&&$('modalActions').lastChild.disabled,'confirm round dimensions and require grade');
 $('draft_material').value='S45C';$('draft_material').dispatchEvent(new Event('input',{bubbles:true}));
 assert($('draft_barDiameter').value==='155','show separate stock allowance');
 $('draft_barDiameter').value='120';$('draft_barDiameter').dispatchEvent(new Event('input',{bubbles:true}));
 assert($('modalActions').lastChild.disabled,'undersized stock cannot be accepted');
 closeDialog();
 assert(!current&&!read().material,'cancel leaves estimate unchanged');
 $('completeSpec').click();$('draft_material').value='SUS304';$('draft_material').dispatchEvent(new Event('input',{bubbles:true}));
 $('modalActions').lastChild.click();
 assert(current&&current.r.process.mode==='mixed'&&totals().ok&&current.r.total===Pricing.estimate({...read(),height:150,barDiameter:155},1).total,'confirmed preview prices the same part');
 load({filename:'sheet.pdf · 1쪽',image:original,spec:{length:42,width:150,height:150}});
 assert(!current&&!$('quotePreview').hidden&&$('quotePreview').textContent.includes('SUS304'),'missing material alone displays estimates');
 load({filename:'D150x42L.pdf · 1쪽',sourcePages:2,image:original});
 assert(!current&&$('quotePreview').hidden,'multi-page PDF cannot infer uniform dimensions');
 const file=i=>new File([Uint8Array.from(atob(examples[i].split(',')[1]),c=>c.charCodeAt(0))],'Part-'+i+'.png',{type:'image/png'});
 preset(1);state.starter=true;
 await importFiles([file(1),file(2)]);
 assert(jobs.length===2&&totals().total===540909&&!$('batch').hidden,'multi file import replaces starter and sums prices');
 setQty(1);const first=current.r.total;focusJob(1);
 assert(first!==405750&&current.r.total===135159,'independent quantities');
 $('vat').click();focusJob(0);
 assert(current.q===1&&!read().vat&&totals().total===first+148675,'per item VAT persists');
 $('width').value='';change();focusJob(1);
 assert(!totals().ok&&$('pdf').disabled&&$('save').disabled,'invalid row blocks partial totals');
 focusJob(0);fill({width:presets[1].spec.width});setQty(10);
 assert(totals().total===554425,'recover missing field');
 await $('save').onclick();
 const group=groupHistory(await call('list')).find(g=>g.length===2);
 assert(group&&group[0].groupIndex===0&&group[1].groupIndex===1,'grouped history');
 load({});await restore(group);
 assert(jobs.length===2&&state.image===examples[1]&&jobs[1].image===examples[2]&&totals().total===554425,'restore group and order');
 for(const {id} of group)await call('delete',{id});
 focusJob(1);$('vat').click();focusJob(0);
 await importFiles([new File(['bad'],'invalid.png',{type:'image/png'}),file(2)]);
 assert(jobs.length===3&&selected===2&&$('modal').open,'append and skip broken file');
 closeDialog();dropJob(2);$('modalActions').lastChild.click();focusJob(0);
 assert(jobs.length===2&&totals().total===540909,'remove one item');
 $('toast').hidden=true;window.scrollTo(0,0);await call('capture',{name:'normal'});
 $('batchDetails').click();assert($('modalContent').innerText.includes('540,909원'),'totals dialog');closeDialog();
 document.body.classList.add('android');await call('capture',{name:'phone'});
 assert(innerWidth<450&&document.documentElement.scrollWidth<=innerWidth,'mobile layout');
 document.body.classList.remove('android');await call('capture',{name:'normal'});
 await $('pdf').onclick();


 await batchVision();
 assert($('modalContent').textContent.includes('Gemini Helium · 추론 중간')&&$('modalContent').textContent.includes('유료'),'paid notice on batch');
 closeDialog();
 const nativeCall=call;
 let calls=0;
 try{
  call=async action=>{
   if(action!=='analyze')throw Error('unexpected request');
   calls++;return {holes:4+calls,_usedModel:visionModel}
  };
  const waitReview=async()=>{
   for(let i=0;i<100;i++){
    if($('modal').open&&$('ai_holes'))return;
    await new Promise(done=>setTimeout(done,30))
   }
   throw Error('no AI review dialog')
  };
  await vision();
  assert(calls===1&&!!$('ai_holes')&&!busy,'one-click analysis opens review');
  closeDialog();calls=0;
  const run=runBatch([0,1]);await waitReview();
  assert($('modalContent').textContent.includes(visionModel)&&$('modalContent').textContent.includes('추론 중간'),'display serving model and effort');
  $('modalActions').querySelector('.primary').click();
  await waitReview();$('modalActions').firstChild.click();await run;
  assert(calls===2&&jobs[0].spec.holes==5&&jobs[1].spec.holes==1,'AI batch apply then skip with mock');
  const stop=runBatch([0,1]);await waitReview();closeDialog();await stop;
  assert(calls===3,'cancel prevents remaining requests');
  call=async()=>{calls++;throw Error('429')};await runBatch([0,1]);
  assert(calls===4&&!busy&&$('toast').textContent.includes('429'),'rate limit stops batch without retries');
 }finally{call=nativeCall}
 await importFiles(Array.from({length:21},(_,i)=>file(i%2+1)),true);
 assert(jobs.length===20&&$('modal').open&&totals().total===5409090,'cap batch at 20');
 closeDialog();jobs.forEach((j,i)=>j.name=(String(i+1)+'번 시험용 '+'가나다라마바사'.repeat(7)).slice(0,50));
 prepareGroupPrint(totals());
 assert($('print').querySelectorAll('.printSheet').length===3&&$('print').querySelectorAll('.printSheet tbody tr').length===20,'paginated quote');
 assert($('print').querySelectorAll('.processSheet').length===10&&$('print').querySelectorAll('.processTable').length===20,'all 20 process tables');
 await call('pdf',{test:'multi'});$('print').replaceChildren();
 load({spec:presets[1].spec});await importFiles([file(2)]);
 assert(jobs.length===2&&totals().total===540909,'retain a manual item on append');
 const un64=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0));
 const pdfOne=new File([un64(await call('pdfFixture'))],'예제.PDF',{type:'application/octet-stream'});
 const pdfMany=new File([un64(await call('pdfFixture',{test:'multi'}))],'묶음.pdf',{type:'application/pdf'});
 function cadFixture(png){
  const signature=Uint8Array.from('1f256d07d43628289d57ca3f9d44102b'.match(/../g),v=>parseInt(v,16));
  const buffer=new Uint8Array(110+png.length),view=new DataView(buffer.buffer);
  buffer.set(new TextEncoder().encode('AC1032'));view.setUint32(13,64,true);buffer.set(signature,64);
  view.setUint32(80,png.length+10,true);buffer[84]=1;buffer[85]=6;
  view.setUint32(86,94,true);view.setUint32(90,png.length,true);
  buffer.set(png,94);buffer.set(signature.map(x=>x^255),94+png.length);
  return buffer
 }
 const cadFile=new File([cadFixture(bytes)],'테스트.DWG',{type:'application/octet-stream'});
 const blankCad=new File([cadFixture(new Uint8Array())],'비어있음.dwg',{type:'image/vnd.dwg'});
 const waitFor=async check=>{
  for(let n=0;n<160;n++){
   if(check())return;
   await new Promise(done=>setTimeout(done,50))
  }
  throw Error('PDF selection timed out: '+$('modalContent').innerText)
 };
 assert(pageNumbers('1, 3-5, 4',5,4).join()==='0,2,3,4','ranges ignore duplicate pages');
 let rejected=0;for(const input of ['0','3-1','2,7','1-5','1000000000000','2.1','']){
  try{pageNumbers(input,5,4)}catch{rejected++}
 }
 assert(rejected===7,'invalid ranges and overflow rejected');
 const reading=importFiles([pdfMany,file(1),cadFile,pdfOne],true);
 await waitFor(()=>$('pdfThumb')&&!$('pdfThumb').hidden);
 await $('pdfThumb').decode();assert(Math.max($('pdfThumb').naturalWidth,$('pdfThumb').naturalHeight)<=660,'native PDF thumbnail');
 $('pageRange').value='1, 3';$('pageRange').oninput();
 await call('capture',{name:'pages'});
 document.body.classList.add('android');await call('capture',{name:'phone'});
 assert($('modal').getBoundingClientRect().right<=document.documentElement.clientWidth&&$('modal').scrollWidth<=$('modal').clientWidth&&$('pageRange').value==='1, 3','phone PDF picker');
 document.body.classList.remove('android');await call('capture',{name:'normal'});
 $('pdfNext').click();await waitFor(()=>$('pdfThumb')&&!$('pdfThumb').hidden);
 assert($('pdfCursor').value==='2'&&$('pageRange').value==='1, 3','page preview independent of selected range');
 $('modalActions').lastChild.click();await reading;
 assert(jobs.length===5&&jobs[0].sourcePage===1&&jobs[1].sourcePage===3&&jobs[4].sourcePage===1,'mixed import and page selection');
 assert(jobs[0].image.startsWith('data:image/')&&jobs[0].image!==jobs[1].image,'two pages rendered independently');
 assert(jobs[2].sample===1&&jobs[3].cad.preview&&jobs[3].image,'DWG preview and image coexist');
 focusJob(3);await call('capture',{name:'cad'});
 await importFiles([blankCad],true);
 assert(jobs.length===1&&!$('noThumb').hidden&&$('vision').disabled&&!current,'no DWG preview keeps manual entry available');
 await linkCad(new File([bytes],'ocr.png',{type:'image/png'}));
 assert(read().length==120&&read().material==='SUS304'&&state.cad.linked==='ocr.png','companion fills empty fields from Windows OCR');
 fill(presets[1].spec);change();const beforeLink=current.r.total;
 await linkCad(pdfOne);
 assert(jobs.length===1&&current.r.total===beforeLink&&state.cad.linked.includes('예제.PDF')&&state.image,'companion PDF preserves manual fields');
 const skip=importFiles([pdfMany]);await waitFor(()=>$('pageRange'));closeDialog();await skip;
 assert(jobs.length===1&&!busy,'skip PDF without adding a row');
 await importFiles([new File(['damaged'],'bad.pdf'),new File(['damaged'],'bad.dwg')]);
 assert($('modal').open&&jobs.length===1&&!busy,'bad drawings keep previous work');closeDialog();
 const linking=linkCad(pdfMany);await waitFor(()=>$('pdfCursor'));
 $('pdfNext').click();$('modalActions').lastChild.click();await linking;
 assert(jobs.length===1&&state.cad.linked.includes('2쪽')&&current.r.total===beforeLink,'link selected PDF page without increasing quantity');
 await importFiles([cadFile],true);fill(presets[1].spec);change();
 await $('save').onclick();const savedCad=state.cadId;
 assert(!!savedCad&&!$('cadExport').hidden,'archive CAD original');
 load({});await restore([{id:savedCad}]);
 assert(state.image&&state.cadId===savedCad&&!!state.cad.preview,'restore CAD and preview');
 await $('save').onclick();const copiedCad=state.cadId;
 await call('delete',{id:savedCad});
 assert(copiedCad!==savedCad&&await call('cadExport',{id:copiedCad}),'saved copy retains independent original');
 await call('delete',{id:copiedCad});
 let gone=false;try{await call('cadExport',{id:copiedCad})}catch{gone=true}
 assert(gone,'deleted archive unavailable');
 load({});assert(!current&&$('pdf').disabled,'no pricing invalid');
 await call('capture',{name:'empty'});
 }catch(e){results.push(e.toString(),e.stack)}
 chrome.webview.postMessage({id:999,action:'done',args:{message:results.join('\n')}});
})();

