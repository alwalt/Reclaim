// Run with Node and jsdom. All data and network calls are synthetic.
const {JSDOM,VirtualConsole}=require('jsdom');
const assert=require('node:assert/strict');
const source=require('./fixture.cjs').script;
const data={'reading-cards-v1':{sources:{local:true,highlight:false,history:false},lines:'Local text',place:'',unit:'F',weatherMode:'off'}};
assert(!source.includes('api.open-meteo.com'));
const key=source.match(/const feedKey='([^']+)'/)[1];
data['reclaim-device-v1']={token:'old'};
let lastURL,dashboardPort=8443;
let requests=0,offline=false,sharedWeather=false,weatherRequests=0;
let deliver,removed=false;
const catalog=[{id:'all',name:'All shared'},{id:'work',name:'Work'}];
function page(delay=false){
 const dom=new JSDOM('<main><div data-ad-slot style="position:static"></div></main>',{
  runScripts:'outside-only',url:'https://www.nytimes.com/example',virtualConsole:new VirtualConsole()
 });
 const w=dom.window,d=w.document;
 const menus=[],roots=[],attach=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opt){const r=attach.call(this,opt);roots.push(r);return r};
 w.HTMLElement.prototype.getBoundingClientRect=()=>({width:640,height:220});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose()};
 w.GM_registerMenuCommand=(_,f)=>menus.push(f);
 w.GM_setValue=(k,v)=>data[k]=v;
 w.GM_getValue=(k,v)=>data[k]??v;
 w.GM_xmlhttpRequest=req=>{
  lastURL=req.url;requests++;
  if(offline)return req.onerror();
  assert.equal(req.method,'GET');assert(req.anonymous);assert(!req.headers);
  if(req.url.endsWith('/weather')){weatherRequests++;req.onerror();return}
  const id=new URL(req.url).searchParams.get('profile')||'all';
  if(removed&&id==='work')return req.onload({status:404,responseText:JSON.stringify({profiles:catalog.slice(0,1)})});
  const result={userscript_version:'999999.0.1',dashboard_port:dashboardPort,profile:id,profiles:catalog,policy:{weather:id==="all"&&sharedWeather},
   day:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date()),
   cards:(id==='work'?['word','history']:['word','wikipedia','history','highlight']).map(kind=>({kind,body:kind+' <b>sample</b>',title:kind==='word'?'serendipity':'Title',by:'Author'}))
  };
  deliver=()=>req.onload({status:200,responseText:JSON.stringify(result)});
  if(!delay)deliver();
 };
 w.eval(source);
 return {d,menus,roots,close:()=>w.close()};
}
let p=page();assert(!data['reclaim-device-v1']);assert.equal(data[key].rows.length,4);
assert.equal(requests,1);p.close();
offline=true;data[key].at-=7*3600000;data[key].checked=data[key].at;
p=page();assert.equal(requests,2);
const article=p.roots.find(r=>r.querySelector('article')).querySelector('article');
const seen=new Set();
for(let i=0;i<5;i++){
 const definition=article.querySelector('p'),heading=article.querySelector('h2');
 seen.add(definition.textContent);
 if(definition.textContent.startsWith('word ')){
  assert.equal(heading.hidden,false);
  assert.equal(heading.textContent,'serendipity');
  assert.equal(heading.nextElementSibling,definition);
  assert.equal(article.querySelector('footer').textContent,'Author');
 }else{
  assert(heading.hidden);
  assert.equal(heading.textContent,'');
  assert.equal(article.querySelector('footer').textContent,'Title · Author');
 }
 assert(!article.querySelector('b'));article.querySelector('button').click();
}
assert.equal(seen.size,4);assert(!seen.has('Local text'));assert(seen.has('highlight <b>sample</b>'));
assert.equal(article.querySelector('button').textContent,'Next →');
assert.equal(p.menus.length,1);p.menus[0]();
const dialog=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
assert(dialog.textContent.includes('Reclaim v999999.0.1 is available'));
const tabs=dialog.querySelectorAll('nav button');
assert.deepEqual(Array.from(tabs,t=>t.textContent),['Preview','Profile','This site','Display','My rules','Server']);
tabs[1].click();
assert.equal(dialog.querySelector('#local-notes,#csv,#lines'),null);
assert.equal(dialog.querySelector('#weather-layout').value,'editorial');
assert.equal(data['reading-cards-v1'].lines,'Local text');
assert.equal(dialog.querySelector('#profile').options.length,2);
p.close();data[key].at-=48*3600000;p=page();assert(!data[key]);p.menus[0]();
assert(!p.roots.some(r=>r.textContent.includes('READING NOTES')||r.textContent.includes('Reading journal')));
assert.equal(data['reading-cards-v1'].sources.local,true);
p.close();
offline=false;sharedWeather=true;
data['reading-cards-v1'].weatherMode='off';
p=page();assert(weatherRequests>0);
const weatherKey=source.match(/const weatherKey='(weather-[a-z0-9]+)'/)[1];
data[weatherKey]={as_of:1};sharedWeather=false;
p.menus[0]();
const menu=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
const prev=weatherRequests;
Array.from(menu.querySelectorAll('button')).find(b=>b.textContent==='Sync now').click();
assert.equal(data[weatherKey],null);
assert.equal(weatherRequests,prev);
p.close();
delete data[key];sharedWeather=false;
p=page(true);p.menus[0]();
const fresh=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
fresh.querySelectorAll('nav button')[1].click();
assert.match(fresh.querySelector('#shared-loaded').textContent,/Loading/);
deliver();
assert.match(fresh.querySelector('#shared-loaded').textContent,/Readwise .1.*History .1.*Wikipedia .1.*Vocabulary .1/);
assert.equal(fresh.querySelector('#page-placement').textContent,'1 card placed on this page.');
const picker=fresh.querySelector('#profile');
const sync=Array.from(fresh.querySelectorAll('button')).find(b=>b.textContent==='Sync now');
sync.click();const stale=deliver;
picker.value='work';picker.onchange();deliver();stale();
assert.equal(data[key].profile,'work');
assert.deepEqual(Array.from(data[key].rows,r=>r.kind),['word','history']);
assert(!fresh.querySelector('#shared-loaded').textContent.includes('Readwise'));
p.close();
p=page();p.menus[0]();
const again=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
assert.equal(again.querySelector('#profile').value,'work');
removed=true;
Array.from(again.querySelectorAll('button')).find(b=>b.textContent==='Sync now').click();
assert.equal(data[key],null);assert(again.textContent.includes('Profile unavailable'));
assert(!p.d.querySelector('[data-fit]'));
p.close();
removed=false;p=page();p.menus[0]();
const panel=p.roots.find(r=>r.querySelector('dialog')).querySelector('section[aria-label=Server]');
const address=panel.querySelector('input'),[test,save,reset,install]=panel.querySelectorAll('button');
let opened;address.ownerDocument.defaultView.open=(...args)=>opened=args;
test.click();assert(save.disabled&&install.disabled);assert.match(panel.textContent,/No reinstall/);
dashboardPort=19443;test.click();assert(!install.disabled&&save.disabled);
install.click();assert.deepEqual(opened,['https://127.0.0.1:19443/Reclaim.user.js','_blank','noopener,noreferrer']);
dashboardPort=8443;reset.click();test.click();assert(install.disabled);
address.value='http://127.0.0.1:9090';test.click();assert(!save.disabled&&install.disabled);
save.click();assert(install.disabled);assert.match(panel.textContent,/No reinstall/);
for(const bad of ['http://8.8.8.8:8080','http://user:pass@localhost:8080','http://127.0.0.1:8080/path','javascript:bad']){
 address.value=bad;test.click();assert(save.disabled);
}
address.value='http://10.0.0.25:8080';offline=true;test.click();assert(save.disabled);
offline=false;test.click();assert(!save.disabled);
address.value='http://10.0.0.26:8080';save.click();assert.equal(data[key].profile,'all');assert(install.disabled);
test.click();assert(install.disabled);save.click();assert(!install.disabled);install.click();assert.equal(opened[0],'https://10.0.0.26:8443/Reclaim.user.js');assert(lastURL.startsWith('http://10.0.0.26:8080/cards'));assert.equal(data[key].profile,'all');
p.close();p=page();p.menus[0]();
assert.equal(p.roots.find(r=>r.querySelector('dialog')).querySelector('#feed-url').value,'http://10.0.0.26:8080');
const reopened=p.roots.find(r=>r.querySelector('dialog')).querySelector('section[aria-label=Server]');
const actions=reopened.querySelectorAll('button');assert(!actions[3].disabled);
dashboardPort='malicious.example';actions[0].click();assert(actions[3].disabled);
p.close();
console.log('PASS server validation, failed test, saved feed, reconnect');
console.log('PASS profile switch, stale response isolation, persistence and removal');
console.log('PASS delayed feed after reopening and live counts');
console.log('PASS anonymous fetch, cached rotation, safe rendering, preferences, server-only content and expiry');
