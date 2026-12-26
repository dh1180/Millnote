(async()=>{
 const results=[];
 const assert=(test,msg)=>{results.push((test?'PASS ':'FAIL ')+msg);if(!test)throw new Error(msg)};
 try{
 await call('capture',{name:'main'});
 assert(current.r.total===405750 && current.r.unit===40575,'1st example');
 await pdf();
 $('costTab').click();$('calibrate').click();$('vendorNet').value='460000';$('vendorNet').oninput();
 assert(!$('modalActions').lastChild.disabled,'net calibration preview');$('modalActions').lastChild.click();
 assert(Math.abs(current.r.subtotal-460000)<=10,'calibration applied');
 $('resetRates').click();assert(current.r.subtotal===405750,'reset');$('specTab').click();$('toast').hidden=true;
 $('range').click();assert($('tierRows').innerText.includes('32,460~48,690원'),'sensitivity view');
$('range').click();
await settings();
assert($('model').value==='google/gemini-4-neon','Gemini Neon default and migrated Flash profile');
$('token').value="placeholder-test-not-a-secret";
$('remember').checked=true;
await call('config',{model:$('model').value,key:$('token').value,remember:true});
assert((await call('status')).remember,'encrypted storage');
await call('forget');closeDialog();
const status=await call('status');assert(!status.ready,'clean config');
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


 const nativeCall=call;
 let calls=0;
 try{
  call=async action=>{
   if(action!=='analyze')throw Error('unexpected request');
   calls++;return {holes:4+calls}
  };
  const waitReview=async()=>{
   for(let i=0;i<100;i++){
    if($('modal').open&&$('ai_holes'))return;
    await new Promise(done=>setTimeout(done,30))
   }
   throw Error('no AI review dialog')
  };
  const run=runBatch([0,1]);await waitReview();
  $('modalActions').querySelector('.primary').click();
  await waitReview();$('modalActions').firstChild.click();await run;
  assert(calls===2&&jobs[0].spec.holes==5&&jobs[1].spec.holes==1,'AI batch apply then skip with mock');
  const stop=runBatch([0,1]);await waitReview();closeDialog();await stop;
  assert(calls===3,'cancel prevents remaining requests');
 }finally{call=nativeCall}
 await importFiles(Array.from({length:21},(_,i)=>file(i%2+1)),true);
 assert(jobs.length===20&&$('modal').open&&totals().total===5409090,'cap batch at 20');
 closeDialog();jobs.forEach((j,i)=>j.name=(String(i+1)+'번 시험용 '+'가나다라마바사'.repeat(7)).slice(0,50));
 prepareGroupPrint(totals());
 assert($('print').querySelectorAll('.printSheet').length===3&&$('print').querySelectorAll('tbody tr').length===20,'paginated quote');
 await call('pdf',{test:'multi'});$('print').replaceChildren();
 load({spec:presets[1].spec});await importFiles([file(2)]);
 assert(jobs.length===2&&totals().total===540909,'retain a manual item on append');
 load({});assert(!current&&$('pdf').disabled,'no pricing invalid');
 await call('capture',{name:'empty'});
 }catch(e){results.push(e.toString(),e.stack)}
 chrome.webview.postMessage({id:999,action:'done',args:{message:results.join('\n')}});
})();

