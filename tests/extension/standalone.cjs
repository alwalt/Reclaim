// Exercise the actual distribution with mock browser messages and fake IndexedDB.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
global.indexedDB=require('fake-indexeddb').indexedDB;
const firefox=process.argv[2]==='firefox',api=firefox?'browser':'chrome';
const path=firefox?'dist/Reclaim-Firefox/':'dist/Reclaim/',file=name=>fs.readFileSync(path+name,'utf8');
const manifest=JSON.parse(file('manifest.json'));
const origin=firefox?'moz-extension://a634f0ed-8200-4ab3-abc9-557df31d3a96':'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const page=origin+'/options.html';
function event(){return {addListener(fn){this.run=fn}}}
const values={},changes=event(),events={onInstalled:event(),onStartup:event(),onMessage:event(),id:'reclaim',
 getURL:name=>origin+'/'+name,getManifest:()=>manifest,openOptionsPage:async()=>{}};
const storage={local:{get:async keys=>structuredClone(Object.fromEntries(keys.filter(k=>k in values).map(k=>[k,values[k]]))),
 set:async data=>Object.assign(values,structuredClone(data))},onChanged:changes};
let consent=['authenticationInfo','locationInfo'];
const extension=global[api]={permissions:{getAll:async()=>({data_collection:consent})},runtime:events,storage,alarms:{onAlarm:event(),get:async()=>null,create:async()=>{}},action:{onClicked:event()}};
function send(m,url=page){
 return new Promise(resolve=>events.onMessage.run(m,{url,id:events.id,tab:{id:1},frameId:0},r=>resolve(structuredClone(r))));
}
async function ask(type,data={},url){
 const r=await send({type,...data},url);assert(!r.error,r.error);return r.value;
}
const wait=async f=>{for(let i=0;i<150;i++){if(f())return;await new Promise(r=>setTimeout(r,8))}throw Error('Timed out')};
function dom(html,url){
 const errors=[],vc=new VirtualConsole();
 vc.on('jsdomError',e=>{if(!e.message.includes('Could not parse CSS'))errors.push(e)});
 const w=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:vc}).window;
 const roots=[],attach=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opts){const r=attach.call(this,opts);roots.push(r);return r};
 w.HTMLElement.prototype.getBoundingClientRect=function(){return {width:600,height:168,top:0,bottom:168}};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose()};
 const onMessage=event();
 w[api]={runtime:{...events,onMessage,sendMessage:m=>send(m,url)},storage:{...storage,onChanged:event()},permissions:{request:async()=>true}};
 return {w,d:w.document,roots,onMessage,errors};
}
const tipUrl='https://buymeacoffee.com/alwalt';
function checkSupport(root){
 const links=root.querySelectorAll('a[href="'+tipUrl+'"]');
 assert.equal(links.length,1);
 assert.equal(links[0].target,'_blank');
 assert(links[0].relList.contains('noreferrer')&&links[0].relList.contains('noopener'));
}
async function client(){
 const env=dom('<main><div data-ad-slot></div><div data-ad-slot>Keep me</div></main>','https://example.org/');
 const {w,d,roots,onMessage,errors}=env;
 await w.eval(file('content.js'));
 await wait(()=>d.querySelector('[data-fit]'));
 assert.equal(d.querySelectorAll('[data-fit]').length,1);
 assert.match(roots[0].textContent,/WORD OF THE DAY/);
 assert(!roots.some(r=>r.querySelector('a[href="'+tipUrl+'"]')));
 onMessage.run({type:'open'},events,()=>{});
 const dialog=roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 assert(dialog.open);assert(dialog.textContent.includes('Library'));
 checkSupport(dialog.querySelector('footer'));
 Array.from(dialog.querySelectorAll("nav button")).find(b=>b.textContent==="This site").click();
 const mode=dialog.querySelector('#site-placement');
 mode.value='off';mode.onchange();assert.equal(d.querySelectorAll('[data-fit]').length,0);
 dialog.querySelector('#reset-placement').click();assert.equal(d.querySelectorAll('[data-fit]').length,1);
 const button=(root,text)=>Array.from(root.querySelectorAll('button')).find(b=>b.textContent===text);
 let copied,opened;
 Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{copied=text}}});
 w.open=(...args)=>{opened=args};
 button(dialog,'Inspect placement').click();
 const inspector=roots.at(-1);
 d.elementsFromPoint=()=>[inspector.host,d.querySelector('[data-ad-slot]')];
 inspector.querySelector('.screen').click();
 button(inspector,'Report website').click();
 assert.equal(copied,undefined);assert.equal(opened,undefined);
 button(inspector,'Copy report').click();
 assert(copied.includes('[Placement] example.org'));
 assert(copied.includes('Reclaim v'+manifest.version));
 assert.equal(opened,undefined);
 button(inspector,'Open GitHub').click();
 assert.deepEqual(opened,['https://github.com/alwalt/Reclaim/issues/new','_blank','noopener,noreferrer']);
 button(inspector,'Close').click();
 await ask('status');assert.equal(errors.length,0);w.close();
 const preview=dom(file('preview.html'),origin+'/preview.html');
 await preview.w.eval(file('content.js'));
 await wait(()=>preview.d.querySelectorAll('[data-fit]').length===3);
 assert.match(preview.d.querySelector('#reclaim-preview-status').textContent,/3 of 3/);
 preview.w.close();
 const opt=dom(file('options.html'),page);
 checkSupport(opt.d);
 assert(opt.d.querySelector('a[href="privacy.html"]'));
 assert(file('privacy.html').includes('Copy report'));
 opt.w.eval(file('options.js'));
 await wait(()=>!opt.d.querySelector('#save').disabled);
 assert.equal(opt.d.querySelector('#version').textContent,manifest.version);
 assert(!opt.d.querySelector('#starter').hidden);
 assert(opt.d.querySelector('#starter a[href="study.html#import"]'));
 assert(!opt.d.querySelector('#weight-anki').parentElement.hidden);
 assert(opt.d.querySelector('#weight-anki').disabled);
 assert(!opt.d.querySelector('[popovertarget="ankiHelp"]').disabled);
 assert.match(opt.d.querySelector('#ankiHelp').textContent,/Website placement to Mixed/);
 assert.equal(opt.d.querySelector('#weight-anki').value,'1');
 const placement=opt.d.querySelector('#easylist').closest('section');
 assert(opt.d.querySelector('#easylist').checked);
 assert.equal(placement.querySelector('label').textContent,'Add EasyList rules (recommended)');
 assert.equal(placement.querySelector('.credits').textContent,'Adapted from EasyList · CC BY-SA 3.0');
 assert.match(file('THIRD_PARTY_NOTICES.md'),/The EasyList authors/);
 for(const href of ['https://easylist.to/','https://creativecommons.org/licenses/by-sa/3.0/']){
  assert(placement.querySelector('a[href="'+href+'"]'));
 }
 assert(opt.d.querySelector('a[href="https://www.geonames.org/"]'));
 assert.equal(file('THIRD_PARTY_NOTICES.md'),fs.readFileSync('THIRD_PARTY_NOTICES.md','utf8'));
 assert(opt.d.querySelector('#connected').hidden);
 for(const [toggle,control] of [['weather','city'],['readwise','token'],['discoveries','word']]){
  const input=opt.d.getElementById(control),switcher=opt.d.getElementById(toggle);
  assert(input.matches(':disabled'));
  switcher.click();assert(!input.matches(':disabled'));
  if(control==='word')input.click();
  switcher.click();assert(input.matches(':disabled'));
 }
 opt.d.getElementById('save').click();
 await wait(()=>!opt.d.getElementById('save').disabled);
 const saved=(await ask('status')).config;
 assert.equal(saved.discoveryChoices.word,true);
 assert.equal(saved.word,false);
 assert.equal((await ask('feed')).rows.length,0,'Pausing discoveries keeps starter vocabulary hidden');
 assert(opt.d.getElementById('word').checked);
 assert(opt.d.getElementById('word').matches(':disabled'));
 opt.d.getElementById('word').checked=false; // Restore the fresh-install fixture for the placement tests.
 opt.d.querySelector('#mix').value='weighted';opt.d.querySelector('#save').click();
 await wait(()=>!opt.d.querySelector('#save').disabled);
 assert.equal((await ask('status')).config.mix,'weighted');
 if(firefox){
  const requests=[];
  opt.w.browser.permissions.request=async args=>{requests.push(args);return false};
  opt.d.getElementById('weather').click();opt.d.getElementById('readwise').click();
  for(const id of ['connect','search']){
   opt.d.getElementById(id).onsubmit({preventDefault(){}});
   await wait(()=>!opt.d.querySelector('#save').disabled);
  }
  assert.deepEqual(requests.map(r=>r.data_collection[0]),['authenticationInfo','locationInfo']);
  assert.match(opt.d.getElementById('message').textContent,/Permission declined/);
 }
 assert.equal(opt.errors.length,0);opt.w.close();
}
async function yahooHomepage(){
 values['reclaim-placement:www.yahoo.com']='restore';
 const {w,d,roots,onMessage,errors}=dom(`<main>
 <ul class="cls-stream-list">
  <li class="cls-card-story"><a href="/news">News story</a></li>
  <li class="cls-stream-ad yahoo-nebula-dense-native-ad">
   <div><div class="yahoo-nebula-ad-placeholder-image"></div><div id="taboola-stream-fp-1"></div></div>
  </li>
  <li class="cls-stream-ad yahoo-nebula-dense-native-ad"><a href="/news">Ad</a></li>
 </ul>
 <div class="cls-ad-rail ad-container">
  <div><div id="sda-LREC3-iframe_1024"></div><div>Advertisement</div></div>
  <div><div id="sda-LREC4-iframe_1024"></div><span></span></div>
  <div><div id="sda-MON2-iframe_1024"></div><span></span></div>
 </div></main>`,'https://www.yahoo.com/');
 try{
  await w.eval(file('content.js'));
  const ad=d.querySelector('.cls-stream-ad'),rail=d.querySelector('.cls-ad-rail');
  const replacements=()=>d.querySelectorAll('[data-reclaim-sponsored]').length;
  await wait(()=>ad.style.display==='none'&&rail.querySelector('[data-fit]'));
  const host=ad.previousElementSibling;
  assert.equal(host.getAttribute('role'),'listitem');
  assert.equal(replacements(),1);
  assert.equal(ad.nextElementSibling.style.display,'');
  assert.equal(d.querySelector('.cls-card-story').style.display,'');
  ad.querySelector('.yahoo-nebula-ad-placeholder-image').remove();
  ad.querySelector('[id]').innerHTML='<a href="/redirect"><span>Ad</span> Gift guide</a>';
  rail.querySelector('#sda-LREC3-iframe_1024').nextElementSibling.remove();
  rail.querySelector('#sda-MON2-iframe_1024').innerHTML='<div><iframe></iframe><img></div>';
  await wait(()=>replacements()===2&&rail.style.display==='none');
  assert(!rail.querySelector('[data-fit]'));
  assert.equal(ad.previousElementSibling,host);
  const story=d.createElement('article');story.textContent='Story';ad.append(story);
  await wait(()=>ad.style.display===''&&replacements()===1);
  assert(!host.isConnected);
  onMessage.run({type:'open'},events,()=>{});
  const dialog=roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
  Array.from(dialog.querySelectorAll('nav button')).find(b=>b.textContent==='This site').click();
  const mode=dialog.querySelector('#site-placement');
  mode.value='off';mode.onchange();
  assert.equal(rail.style.display,'');assert.equal(replacements(),0);
  assert.equal(errors.length,0);
  console.log('PASS Yahoo native story and multi-mount rail, label removal, article protection and pause');
 }finally{w.close()}
}

async function delayedAds(){
 const {w,d,onMessage,roots,errors}=dom(`<main>
  <div class="ad-container"><div id="top_center-frontpage_1024" style="display:none"></div><div>Advertisement</div></div>
  <div class="yahoo-nebula-ad-placeholder-image"></div>
  <div id="sda-LREC3-iframe_1024"></div><div>Advertisement</div>
  <div class="ad-slot"></div><div class="ad-banner"></div></main>`,'https://www.yahoo.com/');
 try{
  await w.eval(file('content.js'));
  const [banner,tile,rail,label,google,ordinary]=d.querySelector('main').children;
  const card=el=>el.querySelector('[data-fit]');
  await wait(()=>[banner,tile,label,google,ordinary].every(card));
  const initial=[banner,tile,label,google].map(card);
  function add(parent,tag,id=''){
   const el=d.createElement(tag);el.id=id;
   el.style.setProperty('visibility','visible','important');
   el.getClientRects=()=>[{width:600,height:168}];
   parent.append(el);return el;
  }
  const frame=add(banner.firstElementChild,'iframe'),image=add(tile,'img');
  const side=add(rail,'iframe'),gpt=add(google,'iframe','google_ads_iframe_123');
  const other=add(ordinary,'iframe');
  const hidden=el=>el.style.visibility==='hidden';
  await wait(()=>[frame,image,side,gpt].every(hidden)&&!card(ordinary));
  assert(!hidden(other));
  [banner,tile,label,google].forEach((el,i)=>assert.equal(card(el),initial[i]));
  banner.firstElementChild.style.display='block';banner.children[1].remove();
  const next=add(tile,'img');image.remove();
  await wait(()=>hidden(next)&&!hidden(image));
  assert.equal(card(tile),initial[1]);assert.equal(card(banner),initial[0]);assert(hidden(frame));
  const headline=d.createElement('h2');headline.textContent='Article';tile.append(headline);
  await wait(()=>!card(tile)&&!hidden(next));assert(headline.isConnected);
  onMessage.run({type:'open'},events,()=>{});
  const dialog=roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
  Array.from(dialog.querySelectorAll('nav button')).find(b=>b.textContent==='This site').click();
  const mode=value=>{const el=dialog.querySelector('#site-placement');el.value=value;el.onchange()};
  mode('fill');
  assert(!card(banner)&&!card(label)&&!card(google));
  assert([frame,side,gpt].every(el=>!hidden(el)));
  mode('restore');assert([frame,side,gpt].every(hidden));
  mode('off');
  assert.equal(d.querySelectorAll('[data-fit]').length,0);
  for(const el of [frame,side,gpt]){
   assert(el.isConnected);assert.equal(el.style.visibility,'visible');
   assert.equal(el.style.getPropertyPriority('visibility'),'important');
  }
  assert.equal(errors.length,0);
  console.log('PASS delayed Yahoo and Google ads, refresh, ordinary iframe, article, Fill and pause');
 }finally{w.close()}
}

async function creditCards(){
 // Render each provider alone so a randomized mix cannot skip attribution checks.
 const original=global.fetch;
 try{
  global.fetch=async url=>{
   const u=new URL(url);
   if(u.pathname.includes('onthisday'))return Response.json({events:[{year:1920,text:'Event'}]});
   if(u.hostname==='en.wikipedia.org')return Response.json({query:{pages:[{title:'Article',extract:'A sufficiently long extract from a sample encyclopedia article.'}]}});
   if(u.hostname==='en.wiktionary.org')return Response.json({parse:{text:'<span id="WOTD-rss-title">sample</span><div id="WOTD-rss-description">Example</div>'}});
   if(u.hostname==='air-quality-api.open-meteo.com')return Response.json({current:{us_aqi:0}});
   if(u.hostname==='api.open-meteo.com')return Response.json({timezone:'UTC',current:{time:1,temperature_2m:10},hourly:{time:[1]},daily:{time:[1]}});
   throw Error('Unexpected provider');
  };
  for(const kind of ['history','wikipedia','word','weather']){
   await ask('save',{config:{[kind]:true,weights:{},location:{name:'Test',lat:1,lon:1,unit:'C'}}});
   const env=dom(file('preview.html'),origin+'/preview.html');
   try{
    await env.w.eval(file('content.js'));
    await wait(()=>env.roots.some(root=>root.querySelector('footer a')));
    const links=env.roots.flatMap(root=>Array.from(root.querySelectorAll('footer a')));
    const has=url=>links.some(a=>a.href.startsWith(url));
    if(kind==='weather'){
     assert(has('https://open-meteo.com/'));
     assert(links.some(a=>a.textContent==='CAMS ENSEMBLE'));
     assert(has('https://creativecommons.org/licenses/by/4.0/'));
    }else{
     assert(has('https://en.'+(kind==='word'?'wiktionary':'wikipedia')+'.org/wiki/'));
     assert(has('https://creativecommons.org/licenses/by-sa/4.0/'));
     assert(env.roots.some(r=>r.textContent.includes('contributors · Adapted')));
    }
   }finally{env.w.close()}
  }
  const weather=(await ask('status')).config;
  assert.equal(weather.location.unit,'C');
  const off=await ask('save',{config:{...weather,weather:false}});
  assert.deepEqual(off.config.location,weather.location);
  assert.equal((await ask('feed')).weather,null);
  await ask('save',{config:{...off.config,weather:true}});
  assert((await ask('feed')).weather);
 }finally{global.fetch=original}
 console.log('PASS rendered provider credits, source and license links');
}
async function test(){
 let calls=0,offline=false,incremental=false,downloads=0;
 assert.deepEqual(manifest.host_permissions,['https://easylist.to/*']);
 assert(!manifest.optional_host_permissions.includes('https://easylist.to/*'));
 global.fetch=async (url,opts)=>{
  if(url==='https://easylist.to/easylist/easylist.txt'){
   downloads++;
   assert.equal(opts.credentials,'omit');
   assert.equal(opts.referrerPolicy,'no-referrer');
   return new Response('[Adblock Plus 2.0]\n! Title: EasyList\n'+Array.from({length:60},(_,i)=>'##.ad-'+i).join('\n'));
  }
  calls++;if(offline)throw Error('offline');
  assert.equal(new URL(url).hostname,'readwise.io');
  assert.equal(opts.headers.Authorization,'Token fake-example');
  if(url.endsWith('auth/'))return new Response(null,{status:204});
  const params=new URL(url).searchParams;
  assert.equal(params.get('includeDeleted'),'true');
  const n=Number(params.get('pageCursor')||0);
  if(params.get('updatedAfter')){
   incremental=true;
   return Response.json({results:[{user_book_id:1,is_deleted:true}],nextPageCursor:null});
  }
  return Response.json({nextPageCursor:n===4?null:String(n+1),results:[{user_book_id:n,title:'Sample '+n,author:'Test',book_tags:[{name:'book-'+n}],
   highlights:Array.from({length:5},(_,i)=>({id:n*5+i,text:'Sample '+(n*5+i),is_favorite:i<2,tags:[{name:i?'other':'first'}]}))}]});
 };
 if(firefox){
  assert(!('version_name' in manifest));
  assert.deepEqual(manifest.background,{scripts:['worker.js'],type:'module'});
  assert.equal(manifest.options_ui.page,'options.html');
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.optional,consent);
 }else assert.equal(manifest.background.service_worker,'worker.js');
 await import('../../'+path+'worker.js');
 const firstView=dom(file('options.html'),page);
 assert(firstView.d.querySelector('#easylist').checked,'EasyList must be checked before settings load');
 firstView.w.close();
 await events.onInstalled.run({reason:'install'});
 assert.equal((await ask('feed')).rows.length,5);
 assert.equal(calls,0);
 assert.equal(downloads,1);
 assert.equal((await ask('markers')).count,60);
 await client();
 await delayedAds();
 await yahooHomepage();
 assert.equal(calls,0);
 assert.equal(downloads,1);
 const {config}=await ask('status');
 assert.equal(config.easylist,true);
 await ask('save',{config:{...config,easylist:false}});
 await import('../../'+path+'worker.js?optout');
 await events.onInstalled.run({reason:'update'});
 await events.onStartup.run();
 await ask('sync');
 assert.equal((await ask('status')).config.easylist,false);
 const returning=dom(file('options.html'),page);
 returning.w.eval(file('options.js'));
 await wait(()=>!returning.d.querySelector('#save').disabled);
 assert.equal(returning.d.querySelector('#easylist').checked,false,'Show saved opt-out');
 returning.w.close();
 assert.equal(await ask('markers'),null);
 assert.equal(downloads,1);
 assert.equal((await ask('feed')).rows.length,5);
 console.log('PASS EasyList default download, cache reuse, opt-out across update, restart and refresh');
 assert((await send({type:'connect',token:'fake-example'},'https://example.org/')).error);
 const first=await ask('connect',{token:'fake-example'});
 assert(first.status.readwise.partial);assert.equal(first.status.readwise.count,20);
 await extension.alarms.onAlarm.run({name:'continue-import'});
 const next=await ask('status');assert.equal(next.status.readwise.count,25);
 assert(!JSON.stringify(next).includes('fake-example'));
 // Simulate a 1.2 library with a recent successful sync and no filter metadata.
 await new Promise((resolve,reject)=>{
  const open=indexedDB.open('reclaim-local',1);
  open.onsuccess=()=>{
   const tx=open.result.transaction('library','readwrite'),store=tx.objectStore('library'),get=store.get('readwise');
   get.onsuccess=()=>{
    const b=get.result;delete b.metadata;
    for(const c of b.cards.values()){delete c.favorite;delete c.tags}
    store.put(b,'readwise');
   };
   tx.oncomplete=()=>{open.result.close();resolve()};tx.onabort=()=>reject(tx.error);
  };
  open.onerror=()=>reject(open.error);
 });
 const beforeUpdate=calls;
 await import('../../'+path+'worker.js?upgrade');
 await events.onInstalled.run({reason:'update'});
 assert.equal((await ask('feed')).deck.total,25);
 await import('../../'+path+'worker.js?resume');
 await events.onStartup.run();await events.onStartup.run();
 assert.equal(calls,beforeUpdate+5);assert.equal(incremental,false);
 assert((await ask('status')).selection.tags.includes('book-4'));
 const demo=dom(file('preview.html'),origin+'/preview.html');
 await demo.w.eval(file('content.js'));
 await wait(()=>demo.d.querySelectorAll('[data-fit]').length===3);
 assert.match(demo.roots[0].textContent,/READWISE/);
 Array.from(demo.roots[0].querySelectorAll('button')).find(b=>b.textContent.includes('Next')).click();
 await ask('status');
 assert.deepEqual((await ask('feed')).deck.seen,[]);
 demo.w.close();
 const batch=await ask('feed');
 assert.equal(batch.rows.length,20);assert.equal(batch.deck.total,25);
 assert(await ask('seen',{...batch.deck,index:0}));
 await import('../../'+path+'worker.js?restart');
 assert.deepEqual((await ask('feed')).deck.seen,[0]);
 assert.equal(await ask('seen',{...batch.deck,index:0}),false);
 for(let i=1;i<20;i++)assert(await ask('seen',{...batch.deck,index:i}));
 assert.equal((await ask('feed')).rows.length,5);
 let rejectFetch;
 const original=global.fetch;
 global.fetch=()=>new Promise((_,reject)=>{rejectFetch=reject});
 const pending=ask('sync');
 await wait(()=>rejectFetch);
 const cached=ask('feed');
 let delivered=false;
 cached.then(()=>{delivered=true});
 await wait(()=>delivered);
 assert.equal((await cached).deck.page,1);
 rejectFetch(Error('network unavailable'));await pending;
 global.fetch=original;
 offline=true;
 const failed=await ask('sync');assert(failed.status.readwise.error);
 assert.equal((await ask('feed')).deck.total,25);
 offline=false;
 await ask('sync');assert(incremental);assert.equal((await ask('feed')).deck.total,20);
 const panel=dom(file('options.html'),page);
 const field=id=>panel.d.getElementById(id);
 const ready=()=>wait(()=>!field('save').disabled);
 panel.w.eval(file('options.js'));await ready();
 const beforeFilters=calls;
 const highlights=await ask('feed');
 assert(highlights.rows.some(r=>!r.favorite));
 field('favorites').click();field('book').value='2';
 field('include').value='book-2';field('include').onchange();
 field('exclude').value='other';field('exclude').onchange();
 field('save').click();await ready();
 assert.equal(calls,beforeFilters);
 const favoritePage=dom('<main><div data-ad-slot></div></main>','https://example.org/reading');
 await favoritePage.w.eval(file('content.js'));
 await wait(()=>favoritePage.d.querySelector('[data-fit]'));
 const footer=favoritePage.roots.find(r=>r.host.hasAttribute('data-fit')).querySelector('footer');
 assert.equal(footer.querySelector('[aria-label="Readwise favorite"]').textContent,'★');
 const originalLink=footer.querySelector('a');
 assert.equal(originalLink.href,'https://readwise.io/open/10');
 assert.equal(originalLink.target,'_blank');assert.equal(originalLink.rel,'noopener noreferrer');
 assert.equal(calls,beforeFilters);favoritePage.w.close();
 for(const action of ['feed','shuffle']){
  if(action==='shuffle')await ask(action);
  const filtered=await ask('feed');
  assert.equal(filtered.deck.total,1);
  assert.deepEqual(filtered.rows.map(c=>c.body),['Sample 10']);
  assert(!('tags' in filtered.rows[0]));
  assert.equal(filtered.rows[0].favorite,true);
  assert.equal(filtered.rows[0].highlightId,'10');
  assert(await ask('seen',{...filtered.deck,index:0}));
 }
 await import('../../'+path+'worker.js?filtered');
 assert.equal((await ask('feed')).deck.total,1);
 field('exclude').value='first';field('exclude').onchange();field('save').click();await ready();
 assert.match(field('matches').textContent,/No highlights match/);
 assert.equal((await ask('feed')).rows.length,0);
 field('clearFilters').click();field('save').click();await ready();
 assert.equal((await ask('feed')).deck.total,20);
 assert.equal(panel.errors.length,0);
 // The review endpoint is opt-in. Use real options messages and simulated provider data.
 let reviews=0,missing=false;
 global.fetch=async(url,opts)=>{
  if(url.endsWith('/highlights/9999/'))return new Response(null,{status:404});
  if(!url.endsWith('/review/'))return original(url,opts);
  assert.equal(opts.method||'GET','GET');assert.equal(opts.headers.Authorization,'Token fake-example');
  reviews++;
  return missing?new Response(null,{status:404}):Response.json({review_id:91,
   highlights:[{id:10,note:'private note'},{id:11},{id:9999},{id:10}]});
 };
 const mode=async value=>{
  field('reviewMode').value=value;field('reviewMode').dispatchEvent(new panel.w.Event('change'));
  field('save').click();await ready();
 };
 await mode('only');assert.equal(reviews,1);
 const daily=await ask('feed');
 assert.deepEqual(daily.rows.map(c=>c.body).sort(),['Sample 10','Sample 11']);
 assert(!JSON.stringify(daily).includes('private note'));
 assert.match(field('reviewInfo').textContent,/2 matching/);
 field('exclude').value='other';field('exclude').onchange();field('save').click();await ready();
 assert.equal((await ask('feed')).deck.total,1);
 field('clearFilters').click();await mode('first');
 const priority=await ask('feed');
 assert.equal(priority.deck.total,2);
 assert(await ask('seen',{...priority.deck,index:0}));
 await import('../../'+path+'worker.js?daily');
 await events.onStartup.run();assert.equal(reviews,1);
 assert.deepEqual((await ask('feed')).deck.seen,[0]);
 assert(await ask('seen',{...priority.deck,index:1}));
 const rest=await ask('feed');
 assert.equal(rest.deck.total,18);assert(!rest.rows.some(c=>['Sample 10','Sample 11'].includes(c.body)));
 await ask('sync');assert.equal((await ask('feed')).deck.total,18);
 await ask('shuffle');assert.equal((await ask('feed')).deck.total,2);
 const online=global.fetch;
 global.fetch=async()=>{throw Error('offline')};
 assert((await ask('sync')).status.readwise.reviewRetry);
 assert.equal((await ask('feed')).deck.total,2);
 global.fetch=online;missing=true;
 await ask('sync');assert.equal((await ask('feed')).deck.total,20);
 await mode('only');assert.equal((await ask('feed')).rows.length,0);
 assert.match(field('reviewInfo').textContent,/No review available/);
 await mode('library');assert.equal((await ask('feed')).deck.total,20);
 assert.equal(reviews,3);
 let reviewId=92,completed=false,writes=0;
 global.fetch=async(url,opts)=>{
  if(url.endsWith('/review/complete/')){
   writes++;assert.equal(opts.method,'POST');assert.equal(opts.headers.Authorization,'Token fake-example');
   return Response.json({review_id:reviewId,review_completed:true});
  }
  if(url.endsWith('/review/'))return Response.json({review_id:reviewId,review_completed:completed,highlights:[{id:10},{id:11}]});
  return original(url,opts);
 };
 await mode('first');await ask('sync');
 const finishBatch=async()=>{
  const {deck}=await ask('feed');
  assert.equal(deck.total,2);assert.equal(deck.review.count,0);
  await ask('seen',{...deck,index:0});
  assert.equal((await ask('feed')).deck.review.count,1);
  assert(!(await ask('status')).selection.progress.ready);
  await ask('seen',{...deck,index:1});
  assert((await ask('feed')).deck.review.ready);
 };
 await finishBatch();assert.equal(writes,0);
 // An older build exhausted the review merely from being on screen.
 await new Promise((resolve,reject)=>{
  const open=indexedDB.open('reclaim-local',1);
  open.onsuccess=()=>{
   const tx=open.result.transaction('library','readwrite'),store=tx.objectStore('library'),get=store.get('readwise');
   get.onsuccess=()=>{const b=get.result;delete b.review.manual;store.put(b,'readwise')};
   tx.oncomplete=()=>{open.result.close();resolve()};tx.onabort=()=>reject(tx.error);
  };
  open.onerror=()=>reject(open.error);
 });
 await events.onInstalled.run({reason:'update'});
 await finishBatch();
 await events.onInstalled.run({reason:'update'});
 assert.equal((await ask('feed')).deck.total,18);
 await import('../../'+path+'worker.js?completedTest');
 assert((await ask('status')).selection.progress.ready);
 assert((await send({type:'completeReview',reviewId:'92'},'https://example.org/')).error);
 reviewId++;
 assert.match((await ask('completeReview',{reviewId:'92'})).message,/changed/);
 assert.equal(writes,0);
 await finishBatch();completed=true;
 await ask('completeReview',{reviewId:'93'});assert.equal(writes,0);
 assert.equal((await ask('feed')).deck.total,18);
 reviewId++;completed=false;await ask('sync');await finishBatch();
 field('refresh').click();await ready();
 assert(!field('finishReview').hidden);
 field('finishReview').click();await ready();
 assert.match(field('reviewResult').textContent,/complete in Readwise/);
 assert(field('finishReview').hidden);assert.equal(writes,1);
 await ask('completeReview',{reviewId:'94'});assert.equal(writes,1);
 reviewId++;completed=true;await ask('sync');
 assert.equal((await ask('feed')).deck.total,18);
 // Six distinct IDs across multiple placements. Replaying a stale card must never add credit.
 let ids=[10,11,12,13,14,15],reviewText=false;
 global.fetch=async(url,opts)=>url.endsWith('/highlights/9999/')?new Response(null,{status:404}):url.endsWith('/review/')?
  Response.json({review_id:reviewId,review_completed:false,highlights:ids.map(id=>reviewText?
   {id,text:'Review '+id,title:'Book',author:'Writer',note:'private review note'}:{id})}):original(url,opts);
 reviewId++;await mode('only');await ask('sync');
 const six=await ask('feed');
 for(let i=0;i<5;i++)assert(await ask('seen',{...six.deck,index:i}));
 assert.equal(await ask('seen',{...six.deck,index:0}),false);
 const last=six.rows[5].body;
 await ask('shuffle');
 await import('../../'+path+'worker.js?fiveOfSix');
 const one=await ask('feed');
 assert.equal(one.deck.review.count,5);assert.equal(one.deck.review.remaining,1);
 assert.deepEqual(one.rows.map(c=>c.body),[last]);
 assert.equal(await ask('seen',{...six.deck,index:5}),false);
 const multi=dom('<main>'+('<div data-ad-slot></div>'.repeat(3))+'</main>','https://example.org/review');
 await multi.w.eval(file('content.js'));
 const placements=()=>multi.roots.filter(r=>r.host.hasAttribute('data-fit'));
 await wait(()=>placements().length===3);
 for(const root of placements()){
  assert.equal(root.querySelector('p').textContent,last);
  assert.match(root.querySelector('header').textContent,/5 of 6 viewed/);
  assert.match(root.querySelector('header button:last-child').textContent,/Mark viewed/);
 }
 placements()[0].querySelector('header button:last-child').click();
 await wait(()=>placements().every(r=>r.querySelector('header').textContent.includes('6 of 6 viewed')));
 assert.equal(multi.errors.length,0);multi.w.close();
 assert((await ask('status')).selection.progress.ready);
 // Missing and filtered highlights cannot be credited by rereading the available five.
 reviewId++;ids[5]=9999;await ask('sync');
 const five=await ask('feed');
 for(let i=0;i<5;i++)assert(await ask('seen',{...five.deck,index:i}));
 const blocked=(await ask('feed')).deck.review;
 assert.equal(blocked.missing,1);assert.equal(blocked.remaining,0);assert(!blocked.ready);
 field('refresh').click();await ready();
 assert.equal(field('reviewOriginal').hidden,false);
 assert.equal(field('reviewOriginal').href,'https://readwise.io/reviews/'+reviewId);
 // Updating a previously ID-only review must recover the sixth quote without a full export.
 const upgrade=await new Promise((resolve,reject)=>{
  const open=indexedDB.open('reclaim-local',1);
  open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);
 });
 await new Promise((resolve,reject)=>{
  const tx=upgrade.transaction('library','readwrite'),store=tx.objectStore('library'),get=store.get('readwise');
  get.onsuccess=()=>{const b=get.result;delete b.review.fallback;delete b.review.detailChecked;store.put(b,'readwise')};
  tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
 });
 upgrade.close();reviewText=true;
 const beforeRecovery=calls;
 await import('../../'+path+'worker.js?upgradeReview');
 await events.onInstalled.run({reason:'update'});
 assert.equal(calls,beforeRecovery);
 await import('../../'+path+'worker.js?reviewText');
 const fallback=await ask('feed');
 assert.equal(fallback.deck.review.count,5);assert.equal(fallback.deck.review.missing,0);
 assert.deepEqual(fallback.rows,[{kind:'highlight',body:'Review 9999',title:'Book',by:'Writer',highlightId:'9999',favorite:false}]);
 assert.equal((await ask('status')).status.readwise.count,20);
 field('exclude').value='other';field('exclude').onchange();field('save').click();await ready();
 assert.equal((await ask('status')).selection.progress.filtered,1);
 assert(!(await ask('feed')).rows.some(c=>c.body==='Review 9999'));
 field('clearFilters').click();await mode('first');
 const restored=await ask('feed');
 assert.equal(restored.rows[0].body,'Review 9999');
 assert(await ask('seen',{...restored.deck,index:0}));
 assert((await ask('status')).selection.progress.ready);
 assert(!(await ask('feed')).rows.some(c=>c.body==='Review 9999'));
 await mode('library');assert.equal((await ask('feed')).deck.total,20);
 console.log('PASS sixth highlight recovered from review text, offline restart, filters and library isolation');
 await mode('only');ids[5]=15;await ask('sync');
 assert.equal((await ask('feed')).deck.total,1);
 field('exclude').value='book-3';field('exclude').onchange();field('save').click();await ready();
 assert.equal((await ask('feed')).deck.review.filtered,1);
 assert.match(field('reviewInfo').textContent,/1 filtered out/);
 field('clearFilters').click();await mode('first');
 const recovered=await ask('feed');
 assert.deepEqual(recovered.rows.map(c=>c.body),['Sample 15']);
 assert(await ask('seen',{...recovered.deck,index:0}));
 assert((await ask('status')).selection.progress.ready);assert.equal(writes,1);
 console.log('PASS six-card review recovery, missing imports, filtered last card and stale placement');
 // A sixth highlight missing in both review and export can be fetched by ID.
 reviewId++;ids[5]=9998;reviewText=false;
 let details=0,available=false;
 const oldFetch=global.fetch;
 global.fetch=async(url,opts)=>{
  if(url.endsWith('/highlights/9998/')){
   details++;assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,'Token fake-example');
   return available?Response.json({id:9998,text:'Sixth quote',note:'private'}):new Response(null,{status:404});
  }
  if(url.includes('/export/'))return Response.json({nextPageCursor:null,results:[{user_book_id:111,highlights:[{id:9998,text:''}]}]});
  return oldFetch(url,opts);
 };
 await mode('only');await ask('sync');
 const sparse=await ask('feed');
 assert.equal(sparse.deck.total,5);
 for(let i=0;i<5;i++)assert(await ask('seen',{...sparse.deck,index:i}));
 assert.equal((await ask('status')).selection.progress.missing,1);
 available=true;await ask('sync');
 await import('../../'+path+'worker.js?detail');
 await ask('sync');
 const sixth=await ask('feed');
 assert.equal(details,2);assert.equal(sixth.deck.review.count,5);
 assert.equal(sixth.deck.review.remaining,1);
 assert.deepEqual(sixth.rows,[{kind:'highlight',body:'Sixth quote',by:'',title:'',highlightId:'9998',favorite:false}]);
 assert(await ask('seen',{...sixth.deck,index:0}));
 assert((await ask('status')).selection.progress.ready);assert.equal(writes,1);
 console.log('PASS ID lookup recovers sixth quote across blank exports and restarts without duplicate requests');
 const readyDeck=(await ask('feed')).deck;
 const url='https://example.org/review';
 assert.equal(await ask('finishFromCard',{library:'stale'},url),false);
 assert((await send({type:'finishFromCard',library:readyDeck.library},origin+'/preview.html')).error);
 const view=dom('<div data-ad-slot></div>',url);
 let prompts=0,confirm=false;
 view.w.confirm=message=>{assert.match(message,/Readwise account/);prompts++;return confirm};
 await view.w.eval(file('content.js'));
 await wait(()=>view.d.querySelector('[data-fit]'));
 const root=view.roots.find(r=>r.host.hasAttribute('data-fit'));
 const button=Array.from(root.querySelectorAll('button')).find(b=>b.textContent.includes('Complete Daily Review'));
 assert(button&&!button.hidden);
 button.click();assert.equal(prompts,0); // synthetic DOM clicks cannot prompt
 const click=()=>button.onclick({isTrusted:true});
 await click();assert.equal(prompts,1);assert.equal(writes,1);assert(!button.hidden);
 confirm=true;
 const beforeFinish=global.fetch;
 global.fetch=async(url,opts)=>{
  if(url.endsWith('/review/complete/')){
   assert.equal(opts.method,'POST');writes++;
   return Response.json({review_id:reviewId,review_completed:true});
  }
  return beforeFinish(url,opts);
 };
 await Promise.all([click(),click()]);
 assert.equal(prompts,2);assert.equal(writes,2);
 assert(button.hidden);assert.match(root.querySelector('[role=status]').textContent,/complete in Readwise/);
 assert.equal(await ask('finishFromCard',{library:readyDeck.library},url),false);
 assert.equal(writes,2);assert.equal(view.errors.length,0);view.w.close();
 console.log('PASS on-card confirmation, cancellation, stale cards, synthetic clicks and duplicate prevention');
 await mode('library');global.fetch=original;
 console.log('PASS manual completion, fresh review checks, external completion, duplicates and restart');
 console.log('PASS opt-in review, filters, local progress, restart, priority, no duplicates and missing review');
 let limited=0;
 const clock=Date.now,start=clock();
 Date.now=()=>start;
 global.fetch=async()=>{limited++;return new Response(null,{status:429,headers:{'Retry-After':'120'}})};
 field('refresh').click();await ready();
 assert.match(field('readwiseStatus').textContent,/Next attempt available/);
 panel.w.close();
 await import('../../'+path+'worker.js?limited');
 await extension.runtime.onStartup.run();
 await extension.alarms.onAlarm.run({name:'continue-import'});
 assert.equal((await ask('sync')).status.readwise.limitUntil,start+120000);
 assert.equal(limited,1);assert.equal((await ask('feed')).deck.total,20);
 Date.now=()=>start+120001;
 const deadline=new Date(start+360000).toUTCString();
 global.fetch=async()=>new Response(null,{status:429,headers:{'Retry-After':deadline}});
 await extension.alarms.onAlarm.run({name:'continue-import'});
 assert.equal((await ask('status')).status.readwise.limitUntil,Date.parse(deadline));
 Date.now=()=>start+360001;
 global.fetch=async()=>new Response(null,{status:429});
 assert.equal((await ask('sync')).status.readwise.limitUntil,Date.now()+15*60000);
 Date.now=()=>start+1500000;global.fetch=original;
 assert(!(await ask('sync')).status.readwise.error);
 Date.now=clock;
 assert.equal((await ask('disconnect')).status.readwise.count,0);
 console.log('PASS Readwise filters, no matches, shuffled cycles, retry timers and cached access across restart');
 assert.equal((await ask('feed')).rows.length,5);
 assert(!JSON.stringify(values).includes('fake-example'));
 const providers=await import('../../'+path+'sources.js');
 const library=new Map(),review={ids:['1'],fallback:new Map()};
 const merge=h=>providers.mergeBooks(library,[{user_book_id:4,highlights:[{id:1,...h}]}],review);
 merge({text:'Quote'});merge({text:''});
 assert.equal(review.fallback.get('1').body,'Quote');
 merge({is_discard:true});assert.equal(review.fallback.size,0);
 merge({text:'Quote'});providers.mergeBooks(library,[{user_book_id:4,is_deleted:true}],review);
 assert.equal(review.fallback.size,0);assert.equal(library.size,0);
 assert.equal(providers.parseWord('<span id="WOTD-rss-title">test</span><div id="WOTD-rss-description"><li>A <b>test</b>.</li></div>').body,'A test.');
 const list=providers.parseList('[Adblock Plus 2.0]\n! Title: EasyList\n'+Array.from({length:60},(_,i)=>'##.ad-'+i).join('\n')+'\nexample.org#@#.ad-3\n##body\n##+js(x)');
 assert.equal(list.count,60);
 assert(!providers.siteMarkers(list,'news.example.org').groups[''].includes('.ad-3'));
 assert(providers.siteMarkers(list,'other.org').groups[''].includes('.ad-3'));
 if(firefox){
  const before=calls;
  consent=[];
  await assert.rejects(providers.authorize('fake-example'),/Permission required/);
  await assert.rejects(providers.cities('Test'),/Permission required/);
  assert.equal(calls,before);
  consent=['authenticationInfo','locationInfo'];
  console.log('PASS Firefox manifest, optional data prompts and revoked consent');
 }
 await creditCards();
 console.log('PASS packaged preview, placement controls, settings, storage isolation, incremental Readwise, resumable export, shuffle, offline fallback and disconnect');
}
test().catch(e=>{console.error(e);process.exit(1)});
