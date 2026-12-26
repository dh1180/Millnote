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
 load({});assert(!current&&$('pdf').disabled,'no pricing invalid');
 await call('capture',{name:'empty'});
 }catch(e){results.push(e.toString(),e.stack)}
 chrome.webview.postMessage({id:999,action:'done',args:{message:results.join('\n')}});
})();

