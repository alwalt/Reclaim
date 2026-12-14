// Synthetic data only. Run from the project root with jsdom installed.
const {JSDOM,VirtualConsole}=require('jsdom'), assert=require('node:assert/strict');
const fs=require('node:fs'),cp=require('node:child_process');
const values=JSON.parse(cp.execFileSync('python3',['-c','import preferences as p,json;print(json.dumps(dict(config=p.DEFAULTS,defaults=p.DEFAULTS,choices=p.CHOICES)))'],{cwd:'server'}));
const html=fs.readFileSync('server/dashboard.html','utf8');
const js=require('./fixture.cjs').script;
async function dashboard(){
 const w=new JSDOM(html,{runScripts:'outside-only',url:'https://127.0.0.1:8443/#mock'}).window;
 const d=w.document;let submitted;
 const limits={admin_subnets:['127.0.0.0/8'],allowed_subnets:['127.0.0.0/8']};
 const network={settings:{bind:'*',hostname:'',port:8443,display_port:8080,...limits},limits,address:'127.0.0.1',certificate_host:'localhost',certificate_ip:'127.0.0.1'};
 w.fetch=async(path,opts)=>{
  if(path.endsWith('login'))assert.equal(opts.headers['X-Reclaim-Ticket'],'mock');
  else assert.equal(opts.headers['X-Reclaim-Session'],'session');
  if(opts.body)submitted=JSON.parse(opts.body);
  return {ok:true,json:async()=>path.endsWith('login')?{session:'session'}:
   {network,revision:0,counts:{highlight:1234},status:{},day:'2026-12-13',...JSON.parse(JSON.stringify(values)),...submitted}};
 };
 w.eval(d.querySelector('script').textContent);
 await new Promise(r=>setImmediate(r));
 assert(!d.querySelector('#settings').hidden);assert.equal(w.location.hash,'');
 const form=d.querySelector('#settings'),set=(k,v)=>{form.elements.namedItem(k).value=v;form.oninput()};
 assert.equal(d.querySelectorAll('#shared input:checked').length,5);
 form.elements.namedItem('show_history').click();
 form.elements.namedItem('show_weather').click();
 d.querySelector('#addProfile').click();
 const group=d.querySelector('#profiles fieldset');
 group.querySelector('input[type=text]').value='Study';
 group.querySelector('[value=word]').click();
 set('schedule_timezone','Asia/Tokyo');set('mix','weighted');set('highlight_weight',45);
 assert(d.querySelector('#save').disabled);
 set('history_weight',15);set('batch',12);
 assert.equal(d.querySelector('#save').disabled,false);
 await form.onsubmit({preventDefault(){}});
 assert.equal(submitted.config.schedule_timezone,'Asia/Tokyo');
 assert.equal(submitted.profiles[0].name,'Study');
 assert.deepEqual(submitted.profiles[0].sources,['word']);
 assert.equal(d.querySelector('#profiles input[type=text]').value,'Study');
 assert.deepEqual(submitted.config,{...values.config,schedule_timezone:'Asia/Tokyo',show_history:false,show_weather:false,mix:'weighted',batch:12,highlight_weight:45,history_weight:15});
 d.querySelector('#defaults').click();assert.equal(form.elements.namedItem('batch').value,'8');
 const networkForm=d.querySelector('#listenerForm');
 assert(!d.querySelector('#network').hidden);
 assert.equal(networkForm.elements.namedItem('bind').value,'*');
 networkForm.elements.namedItem('port').value='9443';
 w.confirm=()=>true;
 await networkForm.onsubmit({preventDefault(){}});
 assert.deepEqual(submitted,{...network.settings,port:9443});
 w.close();
}
function client(){
 const w=new JSDOM('<main><div data-ad-slot></div><div data-ad-slot></div></main>',{runScripts:'outside-only',url:'https://example.org',pretendToBeVisual:true,virtualConsole:new VirtualConsole()}).window;
 const d=w.document,roots=[],timers=new Map(),menus={},attach=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opt){const r=attach.call(this,opt);roots.push(r);return r};
 w.HTMLElement.prototype.getBoundingClientRect=()=>({width:640,height:200,top:0,bottom:200});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose()};
 const key='reading-cards-v1',feed=js.match(/const feedKey='([^']+)'/)[1];
 const store={[key]:{lines:'',place:'',unit:'F',weatherMode:'off'}};
 w.GM_getValue=(k,v)=>store[k]??v;w.GM_setValue=(k,v)=>store[k]=v;
 w.GM_registerMenuCommand=(n,f)=>menus[n]=f;
 w.setInterval=(fn,t)=>{timers.set(t,[...(timers.get(t)||[]),fn]);return t};
 w.clearInterval=t=>timers.delete(t);
 let calls=0;
 w.GM_xmlhttpRequest=req=>{
  calls++;
  if(calls>1){assert(req.url.includes('known=sample'));req.onload({status:204,responseText:''});return}
  const cards=['history','highlight'].map(kind=>({kind,body:kind,by:'test',title:'test'}));
  req.onload({status:200,responseText:JSON.stringify({day:'2026-12-13',version:'sample',cards,policy:{mix:'weighted',weights:{history:50,highlight:50}}})});
 };
 w.eval(js);
 assert.equal(d.querySelectorAll('[data-fit]').length,2);
 menus.Reclaim();
 const dialog=roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 const click=title=>Array.from(dialog.querySelectorAll('button')).find(x=>x.textContent===title).click();
 click('Display');
 dialog.querySelector('#theme').value='dark';dialog.querySelector('#limit').value='1';
 dialog.querySelector('#cycle').value='30';dialog.querySelector('#exclusions').value='blocked.example';
 click('Save display');click('Close');
 assert.equal(store[key].cycle,30);assert.equal(store[key].theme,'dark');
 assert.equal(d.querySelectorAll('[data-fit]').length,1);
 const article=roots[0].querySelector('article');
 const before=article.querySelector('p').textContent;
 timers.get(30000)[0]();
 assert.notEqual(article.querySelector('p').textContent,before);
 const after=article.querySelector('p').textContent;
 store[feed].at-=310000;
 timers.get(300000)[0]();assert.equal(calls,2);
 assert.equal(article.querySelector('p').textContent,after);
 menus.Reclaim();const other=roots.find(r=>r.querySelector('dialog[open]')).querySelector('dialog');
 other.querySelectorAll('nav button')[3].click();
 other.querySelector('#exclusions').value='example.org';
 Array.from(other.querySelectorAll('button')).find(x=>x.textContent==='Save display').click();
 assert.equal(d.querySelectorAll('[data-fit]').length,0);
 w.close();
}
dashboard().then(()=>{client();console.log('PASS dashboard, percentages, display settings, cycling, no-change refresh and domain exclusion')}).catch(e=>{console.error(e);process.exit(1)});
