const {JSDOM, VirtualConsole}=require('jsdom');
const assert=require('node:assert/strict'),fs=require('fs');
const firefox=process.argv[2]==='firefox';
const dist=firefox?'dist/Reclaim-Firefox/':'dist/Reclaim/';
const file=name=>fs.readFileSync(dist+name,'utf8');
const source=file('content.js'),manifest=JSON.parse(file('manifest.json'));
const origin=firefox?'moz-extension://example':'chrome-extension://example';
const settings={'reading-cards-v1':{}};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function run(w,code){await w.eval(code);await settle()}
function setup(markup,url='https://example.org/sample'){
 const w=new JSDOM(markup,{url,runScripts:'outside-only',virtualConsole:new VirtualConsole()}).window;
 const d=w.document,roots=[],menus={},requests=[];
 const orig=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opts){const root=orig.call(this,opts);roots.push(root);return root};
 w.HTMLElement.prototype.getBoundingClientRect=function(){return this.closest('[hidden]')?{width:0,height:0}:{width:600,height:175}};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose()};
 const runtime={id:'reclaim',getURL:path=>origin+'/'+path,getManifest:()=>manifest,
  onMessage:{addListener(fn){menus.Reclaim=()=>fn({type:'open'},runtime,()=>{})}},
  async sendMessage(message){
   if(message.type==='markers')return {value:settings['reclaim-easylist-v1']?.list};
   if(message.type!=='feed')throw Error('Unexpected message '+message.type);
   requests.push(message);
   return {value:{rows:['First','Second'].map(body=>({kind:'history',body,title:'History',by:'Example'}))}};
  }};
 const storage={local:{get:async()=>structuredClone(settings),set:async data=>Object.assign(settings,structuredClone(data))},
  onChanged:{addListener(){}}};
 w[firefox?'browser':'chrome']={runtime,storage};
 return {w,d,roots,menus,requests,runtime,storage};
}
function choose(menu,value,id='site-placement'){
 const select=menu.querySelector('#'+id);select.value=value;select.onchange();
}
async function independentTimers(){
 const {w,d,roots,runtime}=setup('<main>'+'<div class="ad-slot"></div>'.repeat(3)+'</main>');
 const observers=new Map(),ticks=new Set();
 let now=0,seq=0,focused=true;
 w.performance.now=()=>now;
 d.hasFocus=()=>focused;
 Object.defineProperty(d,"hidden",{value:false});
 const interval=w.setInterval.bind(w),clear=w.clearInterval.bind(w);
 w.setInterval=(fn,ms)=>ms===100?(ticks.add(fn),fn):interval(fn,ms);
 w.clearInterval=id=>{if(!ticks.delete(id))clear(id)};
 w.IntersectionObserver=class{
  constructor(fn){this.fn=fn}
  observe(host){observers.set(host,this.fn)}
  disconnect(){}
 };
 const advance=ms=>{now+=ms;for(const tick of [...ticks])tick()};
 const send=runtime.sendMessage;
 runtime.sendMessage=async m=>{
  if(m.type==='studyCard'){
   const token=m.token||++seq;
   return {value:{name:'Sample',front:'Question',back:'Answer',token,seconds:token===1?0:5,auto:token===2,intervals:['1m','6m','10m','8d']}};
  }
  if(m.type==='feed')return {value:{rows:[],study:true,placement:{mode:'mixed'}}};
  return send(m);
 };
 await run(w,source);
 const cards=roots.filter(r=>r.querySelector('article'));
 assert.equal(cards.length,3);
 const visibility=(r,ratio)=>observers.get(r.host)([{intersectionRatio:ratio,target:r.host,isIntersecting:ratio>0}]);
 for(const r of cards)visibility(r,1);
 const [,a,b]=cards;
 const left=r=>r.querySelector('progress').value;
 advance(1000);
 assert.equal(left(a),4000);assert.equal(left(b),4000);
 assert.equal(b.querySelector('.timer span').textContent,'4s');
 visibility(b,.3);advance(1000);assert.equal(left(b),4000);
 focused=false;w.dispatchEvent(new w.Event('blur'));advance(6000);
 assert.equal(left(a),3000);
 focused=true;w.dispatchEvent(new w.Event('focus'));await settle();
 visibility(b,1);advance(3100);
 assert.ok(a.textContent.includes('Again'));assert.equal(left(b),900);
 advance(1000);assert.equal(left(b),0);assert.ok(b.textContent.includes('Show answer'));
 assert.equal(ticks.size,0);
 w.close();
 console.log('PASS independent Anki timers, visibility, focus, timed reveal and manual reveal');
}
async function horizontalRows(){
 const hidden='<div hidden><div><div><div><div><div class="ad-slot"></div></div></div></div></div></div>';
 for(const direction of ['row','row-reverse','column']){
  const {w,d,storage}=setup('<main style="display:flex;flex-direction:'+direction+'"><section>Results</section>'+hidden+
   '</main><div style="display:flex"><section>Video</section><div class="ad-slot"></div></div>',
   'https://www.youtube.com/results?search_query=fixture');
  storage.local.get=async()=>({'reclaim-placement:www.youtube.com':'restore'});
  await run(w,source);
  const row=d.querySelector('main');
  assert.equal(row.children.length,direction==='column'?3:2,direction);
  assert.equal(d.querySelectorAll('[data-fit]').length,1);
  if(direction==='column'){
   row.style.flexDirection='row';
   w.dispatchEvent(new w.Event('resize'));
   await new Promise(r=>setTimeout(r,500));
   assert.equal(row.children.length,2,'Remove restored card when layout becomes horizontal');
  }
  w.close();
 }
 console.log('PASS YouTube hidden wrappers, horizontal results, reserved slots and responsive layouts');
}
async function studyModes(){
 for(const [mode,positions,ankiAlone,weight] of [['interval',[3,6]],['mixed',[2,4,6]],['mixed',[1,2,3,4,5,6],true],['mixed',null,false,2],['mixed',null,false,1]]){
  const tile='<div class="ad-slot"></div>';
  const {w,d,roots,runtime}=setup('<main style="background:#191919">'+tile.repeat(6)+'</main>');
  w.IntersectionObserver=class{observe(){} disconnect(){}};
  const send=runtime.sendMessage;
  runtime.sendMessage=async m=>{
   if(m.type==='studyCard')return {value:{name:'Sample',front:'Question',back:'Answer',token:'t',seconds:0}};
   const result=await send(m);
   if(m.type==='feed'){
    if(ankiAlone)result.value.rows=[];
    if(weight)result.value.policy={mix:'weighted',weights:{anki:weight,history:3-weight,weather:10}};
    Object.assign(result.value,{study:true,placement:{mode,every:3}});
   }
   return result;
  };
  await run(w,source);
  const tiles=Array.from(d.querySelectorAll('.ad-slot'));
  const visible=()=>roots.filter(r=>r.host.isConnected&&r.textContent.includes('Show answer'));
  const slot=r=>r.host.closest('.ad-slot')||r.host.getRootNode().host.closest('.ad-slot');
  if(weight)assert.equal(visible().length,2*weight,'Only available sources share weighted turns');
  else assert.deepEqual(visible().map(r=>tiles.indexOf(slot(r))+1),positions);
  const style=visible()[0].querySelector('article').style;
  assert.equal(style.getPropertyValue('--paper'),'transparent');
  assert.equal(style.getPropertyValue('--ink'),'#fffaf1');
  if(mode==='interval'){
   d.querySelector('main').insertAdjacentHTML('afterbegin',tile.repeat(3));
   await new Promise(resolve=>setTimeout(resolve,400));
   assert.equal(visible().length,3);
   assert(visible().some(r=>slot(r)===tiles[2]));
  }
  w.close();
 }
 console.log('PASS interval, mixed with and without other sources, dark backdrop and scrolling');
}
async function mixedStudy(){
 const tick=()=>new Promise(resolve=>setTimeout(resolve,410));
 const tile='<div class="ad-slot"></div>';
 const {w,d,roots,runtime,menus}=setup('<main>'+tile+tile+'</main>');
 w.IntersectionObserver=class{observe(){} disconnect(){}};
 const send=runtime.sendMessage;
 runtime.sendMessage=async m=>{
  if(m.type==='studyCard')return {value:{name:'Sample',front:'Question',back:'Answer',token:'1',seconds:0}};
  const result=await send(m);
  if(m.type==='feed')result.value.study=true;
  return result;
 };
 await run(w,source);
 const main=d.querySelector('main'),first=main.firstElementChild;
 const active=()=>roots.filter(r=>r.host.isConnected&&r.host.hasAttribute('data-fit'));
 const study=()=>active().filter(r=>r.textContent.includes('Show answer'));
 assert.equal(active().length,2);assert.equal(study().length,1);
 main.insertAdjacentHTML('afterbegin',tile);await tick();
 assert.equal(study().length,1);assert.equal(study()[0].host.parentElement,first);
 first.remove();main.insertAdjacentHTML('beforeend',tile);await tick();
 assert.equal(active().length,3);assert.equal(study().length,0);
 main.replaceChildren();main.insertAdjacentHTML('beforeend',tile);await tick();
 assert.equal(active().length,1);assert.equal(study().length,0);
 menus.Reclaim();await settle();
 const preview=roots.find(r=>r.host.closest('dialog')&&r.querySelector('article'));
 assert.equal(preview.querySelector('article').style.color,'rgb(25, 58, 53)');
 assert.equal(preview.host.style.backgroundColor,'rgb(250, 249, 245)');
 w.close();
 console.log('PASS stable Anki placement across scrolling feeds, regular cards and menu contrast');
}
async function redditFeed(){
 const modeKey='reclaim-placement:www.reddit.com';
 settings[modeKey]='restore';
 const url='https://www.reddit.com/';
 const ad='<shreddit-ad-post class="promotedlink" style="display:block!important"><div class="promoted-name-container"><a href="/"><span class="promoted-label">Ad</span></a></div><img><button>Vote</button></shreddit-ad-post>';
 const feed=body=>'<shreddit-feed>'+body+'</shreddit-feed>';
 const card='[data-reclaim-sponsored]';
 const tick=()=>new Promise(resolve=>setTimeout(resolve,400));
 const normal=ad.replaceAll('shreddit-ad-post','shreddit-post');
 const p=setup(feed(normal+ad+ad.replace('promoted-label','other')+ad.replace('promotedlink','other')),url);
 const {d,w}=p,original=d.querySelector('shreddit-ad-post'),parent=original.parentElement;
 await run(w,source);
 assert.equal(d.querySelectorAll(card).length,1);
 assert.equal(original.style.display,'none');
 assert(original.previousElementSibling.matches(card));
 assert.equal(d.querySelector('shreddit-post').style.display,'block');
 const video=original.cloneNode(true);
 video.style.display='block';
 video.querySelector('img').replaceWith(d.createElement('video'));
 parent.append(video);await tick();
 assert.equal(d.querySelectorAll(card).length,2);
 parent.prepend(video);await tick();
 assert.equal(d.querySelectorAll(card).length,2);
 assert(video.previousElementSibling.matches(card));
 const previous=video.previousElementSibling;
 video.remove();await tick();
 assert(!previous.isConnected);
 assert.equal(video.style.display,'block');
 const label=original.querySelector('.promoted-label');
 label.remove();await tick();
 assert(!d.querySelector(card));
 original.querySelector('a').append(label);await tick();
 assert(original.previousElementSibling.matches(card));
 original.classList.remove('promotedlink');await tick();
 assert.equal(original.style.display,'block');
 assert.equal(original.style.getPropertyPriority('display'),'important');
 assert(!d.querySelector(card));
 original.classList.add('promotedlink');await tick();
 assert(original.previousElementSibling.matches(card));
 p.menus.Reclaim();
 const dialog=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 const click=label=>Array.from(dialog.querySelectorAll('button')).find(b=>b.textContent===label).click();
 click('This site');
 assert(dialog.textContent.includes('Sponsored content replacement'));
 choose(dialog,'off');
 assert.equal(original.style.display,'block');
 assert(!d.querySelector(card));
 assert(original.querySelector('button'));
 await settle();w.close();
 delete settings['pause:www.reddit.com'];
 delete settings[modeKey];
 const hidden=ad.replace('display:block','display:none');
 const fresh=setup(feed(hidden),url);
 const saved=settings['reading-cards-v1'];
 settings['reading-cards-v1']={...saved};
 delete settings['reading-cards-v1'].placement;
 await run(fresh.w,source);
 assert(fresh.d.querySelector(card));
 fresh.w.dispatchEvent(new fresh.w.PageTransitionEvent('pageshow',{persisted:true}));
 assert.equal(fresh.d.querySelectorAll(card).length,1);
 fresh.d.dispatchEvent(new fresh.w.KeyboardEvent('keydown',{code:'KeyY',ctrlKey:true,shiftKey:true}));
 assert(!fresh.roots.some(r=>r.querySelector('dialog'))); // Untrusted page event.
 const hot=setup('<input>');
 let shortcut;
 const listen=hot.d.addEventListener.bind(hot.d);
 hot.d.addEventListener=(name,callback,...opts)=>{
  if(name==='keydown')shortcut=callback;
  return listen(name,callback,...opts);
 };
 await run(hot.w,source);
 const key={isTrusted:true,code:'KeyY',ctrlKey:true,shiftKey:true,preventDefault(){},composedPath:()=>[hot.d.querySelector('input')]};
 shortcut(key);assert(!hot.roots.some(r=>r.querySelector('dialog')));
 shortcut({...key,composedPath:()=>[hot.d.body]});
 assert(hot.roots.some(r=>r.querySelector('dialog[open]')));
 await settle();hot.w.close();
 await settle();fresh.w.close();
 settings['reading-cards-v1']=saved;
 assert.equal(saved.placement,'fill');
 const blocked=setup(feed(hidden.repeat(4)),url);
 const posts=[...blocked.d.querySelectorAll('shreddit-ad-post')];
 const before=posts.map(post=>post.outerHTML);
 await run(blocked.w,source);
 assert(!blocked.d.querySelector(card));
 assert.equal(blocked.requests.length,0);
 blocked.menus.Reclaim();
 const controls=blocked.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 const press=label=>Array.from(controls.querySelectorAll('button')).find(b=>b.textContent===label).click();
 press('This site');
 assert(controls.textContent.includes('Hidden sponsored post'));
 choose(controls,'restore');await settle();
 assert.equal(blocked.d.querySelectorAll(card).length,4);
 assert(controls.textContent.includes('Restored sponsored placement'));
 assert(posts.every(post=>post.previousElementSibling.matches(card)));
 const first=posts[0].previousElementSibling;
 await tick();
 assert.equal(first,posts[0].previousElementSibling);
 assert.deepEqual(posts.map(post=>post.outerHTML),before);
 choose(controls,'fill');
 assert(!blocked.d.querySelector(card));
 choose(controls,'restore');
 const stream=posts[0].parentElement;
 stream.hidden=true;await tick();
 assert(!blocked.d.querySelector(card));
 stream.hidden=false;await tick();
 assert.equal(blocked.d.querySelectorAll(card).length,4);
 posts[0].remove();await tick();
 assert.equal(blocked.d.querySelectorAll(card).length,3);
 choose(controls,'off');
 assert(!blocked.d.querySelector(card));
 assert.deepEqual(posts.map(post=>post.outerHTML),before);
 await settle();blocked.w.close();
 delete settings['pause:www.reddit.com'];
 settings[modeKey]='restore';
 const css=setup('<style>shreddit-ad-post{display:none!important}</style>'+feed(ad.replace('style="display:block!important"','')),url);
 await run(css.w,source);
 assert(css.d.querySelector(card));
 const hiddenByCSS=css.d.querySelector('shreddit-ad-post');
 assert(!hiddenByCSS.hasAttribute('style'));
 css.d.querySelector('style').remove();
 hiddenByCSS.classList.add('visible');await tick();
 assert.equal(css.d.querySelectorAll(card).length,1);
 assert.equal(hiddenByCSS.style.display,'none');
 await settle();css.w.close();
 for(const narrow of [true,false]){
  const small=setup(feed(narrow?hidden:ad),url);
  small.d.querySelector(narrow?'shreddit-feed':'shreddit-ad-post').getBoundingClientRect=()=>({width:150,height:100});
  await run(small.w,source);
  assert(!small.d.querySelector(card));
  await settle();small.w.close();
 }
 delete settings['reclaim-placement:www.reddit.com'];
 console.log('PASS Reddit four hidden ads, strict/restore, hidden feed, narrow placements, CSS blocking, removal and pause');
 for(const [markup,origin,rule] of [[feed(ad),'https://example.net/',''],[ad,url,''],[feed(ad),url,'www.reddit.com#@#shreddit-ad-post'],[feed(normal),url,'www.reddit.com##shreddit-post']]){
  const test=setup(markup,origin);
  test.storage.local.get=async()=>({'reclaim-personal-rules-v1':rule});
  await run(test.w,source);
  assert(!test.d.querySelector(card));
  await settle();test.w.close();
 }
 const empty=setup(feed(ad),url);
 empty.storage.local.get=async()=>({});
 empty.runtime.sendMessage=async()=>({value:{rows:[]}});
 await run(empty.w,source);
 assert(!empty.d.querySelector(card));
 assert.equal(empty.d.querySelector('shreddit-ad-post').style.display,'block');
 await settle();empty.w.close();
 console.log('PASS Reddit scope, image and video, scrolling, removal, verification, pause, exceptions and no cards');
}
(async()=>{
 const p=setup('<main><div class="ad-slot">Keep this</div><form><div data-ad-slot></div></form><div contenteditable><div class="ad-container"></div></div></main>');
 await run(p.w,source);assert.equal(p.requests.length,0);assert.equal(p.roots.length,0);
 const late=p.d.createElement('div');late.id='div-gpt-ad-42';p.d.body.append(late);
 await new Promise(r=>setTimeout(r,400));assert.equal(p.requests.length,1);assert(late.querySelector('[data-fit]'));
 late.append('Real content');await new Promise(r=>setTimeout(r,400));assert.equal(late.children.length,0);
 assert.deepEqual(Object.keys(p.menus),['Reclaim']);p.menus.Reclaim();
 const menu=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 const click=label=>Array.from(menu.querySelectorAll('button')).find(b=>b.textContent===label).click();
 click('This site');
 assert.equal(menu.querySelector('#default-placement').value,'restore');
 assert.deepEqual([...menu.querySelector('#site-placement').options].map(o=>o.value),['off','fill','restore']);
 assert.equal(menu.querySelector('#site-placement').value,'restore');
 assert(!menu.querySelector('#reset-placement'));
 choose(menu,'fill');
 assert.equal(settings['reclaim-placement:example.org'],'fill');
 choose(menu,'restore');
 assert.equal(settings['reclaim-placement:example.org'],'default');
 choose(menu,'off');assert.equal(menu.querySelector('#site-placement').value,'off');click('Close');
 assert.deepEqual(Object.keys(p.menus),['Reclaim']);await settle();p.w.close();
 const paused=setup('<div class="ad-slot"></div>');await run(paused.w,source);
 assert.equal(paused.requests.length,0);assert.equal(paused.roots.length,0);assert.deepEqual(Object.keys(paused.menus),['Reclaim']);
 paused.menus.Reclaim();
 const controls=paused.roots[0].querySelector('dialog');
 assert.equal(controls.querySelector('#site-placement').value,'off');
 controls.querySelector('#reset-placement').click();await settle();assert(paused.d.querySelector('[data-fit]'));
 choose(controls,'manual','pause-duration');assert(!paused.d.querySelector('[data-fit]'));
 Array.from(controls.querySelectorAll('button')).find(b=>b.textContent==='Resume all sites').click();
 assert(paused.d.querySelector('[data-fit]'));
 const control=label=>Array.from(controls.querySelectorAll('button')).find(b=>b.textContent===label).click();
 control('Display');choose(controls,'off','default-placement');
 assert(!paused.d.querySelector('[data-fit]'));
 assert.equal(settings['reading-cards-v1'].placement,'off');
 assert(controls.querySelector('#follow-browser').hidden);
 control('This site');choose(controls,'fill');assert(paused.d.querySelector('[data-fit]'));
 control('Display');choose(controls,'restore','default-placement');
 assert.match(controls.querySelector('#placement-status').textContent,/example.org.*Fill existing spaces/);
 assert(!controls.querySelector('#follow-browser').hidden);
 choose(controls,'off','default-placement');assert(paused.d.querySelector('[data-fit]'));
 controls.querySelector('#follow-browser').click();assert(!paused.d.querySelector('[data-fit]'));
 assert(controls.querySelector('#follow-browser').hidden);
 choose(controls,'fill','default-placement');
 assert(paused.d.querySelector('[data-fit]'));await settle();paused.w.close();
 const other=setup(file('preview.html'),origin+'/preview.html');
 await run(other.w,source);assert.equal(other.d.querySelectorAll('[data-fit]').length,3);
 assert.match(other.d.querySelector('#reclaim-preview-status').textContent,/3 of 3/);
 await settle();other.w.close();
 const off=setup(file('preview.html'),origin+'/preview.html');
 settings['reclaim-placement:example']='off';
 await run(off.w,source);
 assert.match(off.d.querySelector('#reclaim-preview-status').textContent,/Placement is off/);
 delete settings['reclaim-placement:example'];
 await settle();off.w.close();
 await mixedStudy();
 await horizontalRows();
 await studyModes();
 await independentTimers();
 await redditFeed();
 await advancedMarkers();
 await occupiedMarkers();
 await sessionStats();
 await appearanceTests();
 const communityURL='https://news.sample.org/story';
 const community=setup('<main><div class="ad-rail"></div><div class="ad-promo"><img></div><div class="ad-denied"></div><div class="ad-ignored"></div><div class="xyz123"></div></main>',communityURL);
 const cacheKey='reclaim-easylist-v1';
 settings[cacheKey]={
  list:{version:'1234567890abcdef',groups:{'':['.ad-rail','.ad-promo','.ad-denied','.xyz123','.ad-x,body'],
   'sample.org':['#ad-late'],'other.org':['.ad-ignored']}}};
 settings['reclaim-personal-rules-v1']='sample.org#@#.ad-denied';
 await run(community.w,source);
 assert.equal(community.d.querySelectorAll('[data-fit]').length,2);
 assert(community.d.querySelector('.xyz123 [data-fit]'));
 assert(community.d.querySelector('.ad-rail [data-fit]'));
 assert(!JSON.stringify(community.requests).includes('sample.org'));
 community.d.querySelector('main').insertAdjacentHTML('beforeend','<div id="ad-late"></div>');
 await new Promise(r=>setTimeout(r,400));
 assert(community.d.querySelector('#ad-late [data-fit]'));
 community.d.querySelector('.ad-rail').append('content');
 await new Promise(r=>setTimeout(r,400));
 assert(!community.d.querySelector('.ad-rail [data-fit]'));
 await settle();community.w.close();
 delete settings[cacheKey];delete settings['reclaim-personal-rules-v1'];
 console.log('PASS local EasyList matching, exceptions, late insertion, occupied and unsafe elements');
 const nytMarkup='<div class="ad top-wrapper css-rfqw0c" style="min-height:250px"><div id="top" class="place-ad" data-position="top" data-size-key="top" data-lazy-load="true" data-lazy-load-offset=""></div></div>';
 const nytURL='https://www.nytimes.com/story';
 const nyt=setup(nytMarkup,nytURL);
 const topSlot=nyt.d.querySelector('#top');
 topSlot.getBoundingClientRect=()=>({width:1440,height:90});
 await run(nyt.w,source);
 assert(topSlot.querySelector('[data-fit]'));
 const creative=nyt.d.createElement('iframe');
 creative.getClientRects=()=>[{width:728,height:90}];
 topSlot.append(creative);
 await new Promise(r=>setTimeout(r,400));
 assert(!topSlot.querySelector('[data-fit]'));
 assert(creative.isConnected);
 await settle();nyt.w.close();
 for(const [markup,url] of [[nytMarkup,'https://example.net/'],[nytMarkup.replace('data-position="top"','data-position="rail"'),nytURL],['<header>'+nytMarkup+'</header>',nytURL]]){
  const skipped=setup(markup,url);
  await run(skipped.w,source);
  assert(!skipped.d.querySelector('[data-fit]'));
  await settle();skipped.w.close();
 }
 console.log('PASS NYTimes top slot, late ad, domain, position and header restrictions');
 // In Fill mode, late ads must still reclaim the space.
 settings['reclaim-placement:www.yahoo.com']='fill';
 const banner=`<div class="ad-container" style="position:relative">
  <div style="display:none" id="top_center-frontpage_1024"></div>
  <div style="height:90px;width:728px">Advertisement</div>
  <style>@media (min-width:1024px){.ad-container{display:flex}}</style></div>`;
 const yahoo=setup(banner+banner.replace('Advertisement','Top stories')+
  banner.replace('Advertisement','<img src="creative.png">Advertisement')+
  banner.replace('top_center-frontpage_1024','news')+'<div hidden>'+banner+'</div>','https://www.yahoo.com/');
 await run(yahoo.w,source);
 const slot=yahoo.d.querySelector('.ad-container');
 assert(slot.querySelector('[data-fit]'));
 assert.equal(yahoo.d.querySelectorAll('[data-fit]').length,1);
 slot.firstElementChild.append(yahoo.d.createElement('iframe'));
 await new Promise(r=>setTimeout(r,400));
 assert(!slot.querySelector('[data-fit]'));assert(slot.querySelector('iframe'));
 slot.firstElementChild.replaceChildren();
 await new Promise(r=>setTimeout(r,400));
 assert(slot.querySelector('[data-fit]'));
 await settle();yahoo.w.close();
 const railMarkup=`<div class="cls-ad-rail ad-container"><div>
  <div class="mb-3 flex" id="sda-LREC3-iframe_1024"></div>
  <div class="flex size-full" style="height:600px;width:300px">Advertisement</div></div>
  <div><div id="sda-LREC4-iframe_1024"></div><span></span></div></div>`;
 const rail=setup(railMarkup+'<div class="sidebar-ad"></div><div class="ad-slot">Story</div><a href="/private">Account</a>','https://www.yahoo.com/?secret=private');
 const mount=rail.d.getElementById('sda-LREC3-iframe_1024'),label=mount.nextElementSibling;
 label.getBoundingClientRect=()=>({left:2,top:3,width:300,height:600});
 await run(rail.w,source);
 assert(label.querySelector('[data-fit]'));assert.equal(rail.d.querySelectorAll('.ad-container [data-fit]').length,1);
 rail.menus.Reclaim();
 const buttons=(root,title)=>Array.from(root.querySelectorAll('button')).find(b=>b.textContent===title);
 const options=rail.roots.find(r=>r.querySelector('dialog'));
 buttons(options,'This site').click();buttons(options,'Inspect placement').click();
 const inspector=rail.roots.at(-1),screen=inspector.querySelector('.screen');
 let target=label.querySelector('[data-fit]'),copied='';
 rail.d.elementsFromPoint=()=>[inspector.host,target];
 rail.w.navigator.clipboard={writeText:async value=>{copied=value}};
 const requests=rail.requests.length;
 screen.onpointermove({clientX:2,clientY:4});
 assert.equal(inspector.querySelector('.frame').style.width,'300px');
 screen.click();buttons(inspector,'Copy diagnostics').click();
 assert.match(copied,/300 × 600/);assert.match(copied,/Placed/);assert(!copied.includes('private'));
 assert.match(copied,/sda-LREC3-iframe_1024/);
 buttons(inspector,'Copy rule').click();
 assert.equal(copied,'yahoo.com##div[id^="sda-LREC3-iframe_"] + div');
 buttons(inspector,'Pick another').click();target=rail.d.querySelector('.sidebar-ad');screen.click();
 buttons(inspector,'Copy rule').click();assert.equal(copied,'www.yahoo.com##div.sidebar-ad');
 buttons(inspector,'Pick another').click();target=rail.d.querySelector('.ad-slot');screen.click();
 assert.match(inspector.querySelector('pre').textContent,/Skipped/);
 buttons(inspector,'Pick another').click();target=rail.d.querySelector('a');screen.click();
 assert.match(inspector.querySelector('pre').textContent,/Protected/);assert(buttons(inspector,'Copy rule').hidden);
 rail.d.dispatchEvent(new rail.w.KeyboardEvent('keydown',{key:'Escape'}));
 assert(!inspector.host.isConnected);assert.equal(rail.requests.length,requests);
 mount.append(rail.d.createElement('iframe'));await new Promise(r=>setTimeout(r,400));
 assert(!label.querySelector('[data-fit]'));assert(mount.querySelector('iframe'));await settle();rail.w.close();
 const otherRail=setup(railMarkup,'https://elsewhere.org/');await run(otherRail.w,source);
 assert(!otherRail.d.querySelector('[data-fit]'));await settle();otherRail.w.close();
 console.log('PASS rail placement, picker, rule copying, private URL omission, Escape and late ads');
 const tile='<div class="yahoo-nebula-ad-placeholder-image rounded-lg bg-tertiary"></div>';
 const feed=setup(tile+tile+tile,'https://www.yahoo.com/');
 const tiles=feed.d.querySelectorAll('.yahoo-nebula-ad-placeholder-image');
 tiles[2].getBoundingClientRect=()=>({width:130,height:110});
 await run(feed.w,source);
 assert.equal(feed.d.querySelectorAll('[data-fit]').length,2);
 assert(!tiles[2].querySelector('[data-fit]'));
 const image=feed.d.createElement('img');
 image.getClientRects=()=>[{width:260,height:130}];
 tiles[0].append(image);tiles[1].append('Story headline');
 await new Promise(r=>setTimeout(r,400));
 assert.equal(feed.d.querySelectorAll('[data-fit]').length,0);
 assert(image.isConnected);assert.equal(tiles[1].textContent,'Story headline');
 await settle();feed.w.close();
 delete settings['reclaim-placement:www.yahoo.com'];
 const finance=setup(tile,'https://finance.yahoo.com/');
 await run(finance.w,source);assert(!finance.d.querySelector('[data-fit]'));await settle();finance.w.close();
 console.log('PASS Yahoo feed image placeholders, narrow slots, late content and domain scope');
 const elsewhere=setup(banner,'https://notyahoo.com/');
 await run(elsewhere.w,source);assert(!elsewhere.d.querySelector('[data-fit]'));await settle();elsewhere.w.close();
 // Try and save a suggestion while keeping GitHub reports user-initiated.
 const personal='reclaim-personal-rules-v1';
 const demo='<div class="sidebar-ad"></div><div class="sidebar-ad"><button>Account</button></div><div class="ad-banner"></div>';
 const local=setup(demo,'https://www.example.net/private?secret=never');
 await run(local.w,source);
 const sidebar=local.d.querySelector('.sidebar-ad');
 const openPicker=()=>{
  local.menus.Reclaim();
  const ui=local.roots.find(r=>r.querySelector('dialog')?.open);
  buttons(ui,'This site').click();buttons(ui,'Inspect placement').click();
  const pick=local.roots.at(-1);
  local.d.elementsFromPoint=()=>[pick.host,sidebar];
  pick.querySelector('.screen').click();return pick;
 };
 let opened=null;
 local.w.open=url=>{opened=new URL(url)};
 const selectRule=openPicker();
 buttons(selectRule,'Report website').click();
 assert.equal(opened,null);
 buttons(selectRule,'Copy report').click();
 const body=selectRule.querySelector('textarea').value;
 assert(body.includes('www.example.net##div.sidebar-ad'));assert(!/private|secret|Account/.test(body));
 assert.equal(opened,null);
 buttons(selectRule,'Open GitHub').click();
 assert.equal(opened.href,'https://github.com/alwalt/Reclaim/issues/new');
 buttons(selectRule,'Try rule').click();
 assert(sidebar.querySelector('[data-fit]'));assert(!settings[personal]);
 assert.equal(local.d.querySelectorAll('.sidebar-ad [data-fit]').length,1);
 local.d.dispatchEvent(new local.w.KeyboardEvent('keydown',{key:'Escape'}));
 assert(!sidebar.querySelector('[data-fit]'));assert(!settings[personal]);
 const secondPick=openPicker();
 buttons(secondPick,'Save rule').click();
 assert.equal(settings[personal],'www.example.net##div.sidebar-ad');assert(sidebar.querySelector('[data-fit]'));
 buttons(secondPick,'Close').click();
 await settle();local.w.close();
 const fresh=setup(demo,'https://www.example.net/');
 await run(fresh.w,source);assert(fresh.d.querySelector('.sidebar-ad [data-fit]'));
 const manage=()=>{
  fresh.menus.Reclaim();
  const dialog=fresh.roots.find(r=>r.querySelector('dialog')?.open);
  buttons(dialog,'My rules').click();
  return dialog.querySelector('section[aria-label="My rules"]');
 };
 const manageUI=manage(),editor=manageUI.querySelector('textarea');
 assert.equal(editor.value,settings[personal]);
 buttons(manageUI,'Toggle line').click();buttons(manageUI,'Save rules').click();
 assert(!fresh.d.querySelector('.sidebar-ad [data-fit]'));
 assert(settings[personal].startsWith('! '));
 buttons(manageUI,'Toggle line').click();
 const good=editor.value;
 for(const invalid of ['##body','##.ad,body','##div:has(a)','example.net##+js(x)','##[id]','EXAMPLE.NET##.ad',good+'\n'+good]){
  editor.value=invalid;editor.oninput();assert(buttons(manageUI,'Save rules').disabled);
 }
 editor.value=good;editor.oninput();
 const upload=manageUI.querySelector('input[type=file]');
 let input='##*';
 Object.defineProperty(upload,'files',{value:[{size:50,text:async()=>input}]});
 await upload.onchange();assert.equal(editor.value,good);
 input='example.net#@#div.ad-banner';
 await upload.onchange();assert(editor.value.includes(input));assert(!settings[personal].includes(input));
 let download;
 fresh.w.URL.createObjectURL=blob=>{download=blob;return 'blob:example'};
 fresh.w.HTMLAnchorElement.prototype.click=function(){assert.equal(this.download,'ReclaimList-personal.txt')};
 buttons(manageUI,'Export').click();assert.equal(download.size,editor.value.length);
 buttons(manageUI,'Try rules').click();
 assert(!fresh.d.querySelector('.ad-banner [data-fit]'));
 buttons(fresh.roots.at(-1),'Undo').click();
 assert(fresh.d.querySelector('.ad-banner [data-fit]'));
 const another=manage(),field=another.querySelector('textarea');
 field.value=good+'\n'+input;field.oninput();buttons(another,'Try rules').click();
 buttons(fresh.roots.at(-1),'Edit rules').click();
 const edited=fresh.roots.find(r=>r.querySelector('dialog')?.open).querySelector('section[aria-label="My rules"]');
 assert(!edited.hidden);assert.equal(edited.querySelector('textarea').value,good+'\n'+input);
 buttons(edited,'Try rules').click();
 buttons(fresh.roots.at(-1),'Save rules').click();
 assert.equal(settings[personal],good+'\n'+input);
 const clearing=manage(),empty=clearing.querySelector('textarea');
 empty.value='';empty.oninput();buttons(clearing,'Save rules').click();
 assert.equal(settings[personal],'');assert(!fresh.d.querySelector('.sidebar-ad [data-fit]'));
 assert(fresh.d.querySelector('.ad-banner [data-fit]'));await settle();fresh.w.close();
 console.log('PASS local drafts, protected content, trial, undo, persistence, toggle, import/export, exceptions, deletion and report privacy');
 // Exercise custom contributions without shipping test domains to users.
 const custom=source.replace(/const placementRules=(.+);/,(_,json)=>{
  const list=JSON.parse(json);
  list.sites['example.net']=['div[data-promo-space]'];
  list.exceptions['news.example.net']=['div.ad-slot'];
  list.exceptions['disabled.yahoo.com']=list.sites['yahoo.com'];
  return 'const placementRules='+JSON.stringify(list)+';';
 });
 const disabled=setup(banner,'https://disabled.yahoo.com/');
 await run(disabled.w,custom);assert(!disabled.d.querySelector('[data-fit]'));await settle();disabled.w.close();
 const markup='<div class="ad-slot"></div><div id="new"></div><div class="ad-banner"></div>';
 const news=setup(markup,'https://m.news.example.net/');
 await run(news.w,custom);
 assert(!news.d.querySelector('.ad-slot [data-fit]'));
 assert(news.d.querySelector('.ad-banner [data-fit]'));
 news.d.querySelector('#new').setAttribute('data-promo-space','');
 await new Promise(r=>setTimeout(r,400));
 assert(news.d.querySelector('#new [data-fit]'));await settle();news.w.close();
 const sibling=setup(markup,'https://sports.example.net/');
 await run(sibling.w,custom);assert(sibling.d.querySelector('.ad-slot [data-fit]'));await settle();sibling.w.close();
 console.log('PASS domain rules, inherited exceptions and new marker attributes');
 console.log('PASS Yahoo placeholder, hidden variants, late iframe, refill and domain isolation');
 console.log('PASS extension preview, dynamic placement, protected areas, per-host pause, no unnecessary requests, live fixture');
})().catch(e=>{console.error(e);process.exit(1)});

async function advancedMarkers(){
 const {parseList,siteMarkers}=await import('../../'+dist+'sources.js');
 const tracking='div[data-testid="placementTracking"]';
 const structural='div[data-testid="cellInnerDiv"] > div > div[class] > div[class][data-testid="placementTracking"]';
 const pixel=tracking+':has(div[data-testid$="-impression-pixel"])';
 const list=parseList(['[Adblock Plus 2.0]','! Title: EasyList',
  ...Array.from({length:60},(_,i)=>'##.ad-'+i),
  'twitter.com,x.com##'+structural,'twitter.com,x.com##'+pixel,
  'x.com,~help.x.com##.news > div[data-ad-slot]',
  '##div.ad-frame:has(> div[data-ad-id])',
  '##.abc123:not(.skip, .article)','##.rail > div[data-unit="side box"]','##.m42:has(> span.placeholder)',
  '##.bad:has(.one:has(.two))','##.bad:not(.a, body) + main','##div:empty','##div[class]','##.ad-x,body','##div.ad:has(:has(.ad))',
  '##.ad:style(display:none)','##+js(ad)','||example.org^','##[href*="ad"]'].join('\n'));
 assert.equal(list.count,67);
 assert.deepEqual(siteMarkers(list,'help.x.com').groups['x.com'],[structural,pixel]);
 assert.deepEqual(siteMarkers(list,'twitter.com').groups['twitter.com'],[structural,pixel]);
 const cache='reclaim-easylist-v1',mode='reclaim-placement:x.com';
 settings[mode]='restore';
 settings[cache]={list:siteMarkers(list,'x.com')};
 const tick=()=>new Promise(resolve=>setTimeout(resolve,400));
 const tweet='<article data-testid="tweet"><span>Ad</span><div data-testid="tweetText">Message</div></article>';
 const cell=(id,body,attr='')=>'<div data-testid="cellInnerDiv"><div><div class="wrap"><div data-testid="placementTracking" id="'+id+'" '+attr+'>'+body+'</div></div></div></div>';
 const markup='<div class="abc123"></div><div class="abc123 skip"></div><div class="abc123" tabindex="0"></div><div class="abc123 skip">News</div>'+
  '<div class="rail"><div data-unit="side box"></div></div><div class="m42"><span class="placeholder"></span></div>'+
  cell('paid',tweet.replace('<span>Ad</span>',''),'class="post"')+
  cell('hidden',tweet+'<div data-testid="ad-impression-pixel"></div>','style="display:none"')+
  cell('ordinary',tweet.replace('<span>','<span data-testid="tweetText">'))+
  cell('unmatched',tweet)+'<div class="news"><div id="later"></div></div><div class="ad-frame"></div>';
 const {d,w}=setup(markup,'https://x.com/home');
 const count=()=>d.querySelectorAll('[data-reclaim-sponsored]').length;
 await run(w,source);
 assert.equal(count(),2);
 assert.equal(d.querySelectorAll('.abc123 [data-fit]').length,1);
 assert(d.querySelector('.abc123:first-child [data-fit]'));
 assert(d.querySelector('.rail [data-fit]'));
 assert(d.querySelector('.m42 [data-fit]'));
 assert.equal(d.querySelector('#paid').style.display,'none');
 assert.equal(d.querySelector('#ordinary').style.display,'');
 assert.equal(d.querySelector('#unmatched').style.display,'');
 d.querySelector('#paid').removeAttribute('class');
 d.querySelector('#hidden > div').remove();
 d.querySelector('#later').setAttribute('data-ad-slot','1');
 d.querySelector('.ad-frame').innerHTML='<div data-ad-id="3"></div>';
 await tick();
 assert.equal(count(),0);
 assert.equal(d.querySelector('#paid').style.display,'');
 assert(d.querySelector('#later [data-fit]'));
 assert(d.querySelector('.ad-frame [data-fit]'));
 d.querySelector('.ad-frame > div[data-ad-id]').remove();
 await tick();
 assert(!d.querySelector('.ad-frame [data-fit]'));
 w.close();
 for(const value of ['fill','off','restore']){
  settings[mode]=value;
  if(value==='restore')delete settings[cache];
  const page=setup(markup,'https://x.com/home');
  await run(page.w,source);
  assert(!page.d.querySelector('[data-reclaim-sponsored]'));
  page.w.close();
 }
 delete settings[mode];
 console.log('PASS EasyList domains, nested selectors, X replacement without a label, recycling, Fill, Off and opt-out');
}

async function occupiedMarkers(){
 const cache='reclaim-easylist-v1',mode='reclaim-placement:example.org';
 settings[mode]='restore';
 settings[cache]={list:{version:'1234567890abcdef',groups:{'':['.xyz','div.ad-slot','.shell:has(.creative)']}}};
 const {d,w,menus,roots}=setup('<main>'+
  '<div class="xyz" id="full" style="display:flex!important"><a href="/more">Read more</a><img><button>Details</button></div>'+
  '<div class="ad-slot" id="overlap"><iframe></iframe></div>'+
  '<div class="shell" id="outer"><div class="creative xyz"><div class="xyz">Sponsored</div></div></div>'+
  '<div class="xyz"><form><input></form></div><nav><div class="xyz">Menu</div></nav>'+
  '<div class="xyz"><nav>Links</nav></div><div class="xyz" id="tiny">Ad</div>'+
  '<div class="shell">Unmatched</div><div class="xyz" id="late"></div></main>');
 const original=d.querySelector('#full'),link=original.firstChild;
 d.querySelector('#tiny').getBoundingClientRect=()=>({width:300,height:20});
 const tick=()=>new Promise(resolve=>setTimeout(resolve,400));
 const count=()=>d.querySelectorAll('[data-reclaim-sponsored]').length;
 await run(w,source);
 assert.equal(count(),3);
 for(const id of ['full','overlap','outer'])assert.equal(d.getElementById(id).style.display,'none');
 assert(d.querySelector('#late [data-fit]'));
 d.querySelector('#late').insertAdjacentHTML('beforeend','<a href="#">Loaded creative</a>');
 await tick();
 assert.equal(count(),4);
 assert.equal(d.querySelector('#late').style.display,'none');
 original.classList.remove('xyz');
 await tick();
 assert.equal(count(),3);
 assert.equal(original.style.display,'flex');
 assert.equal(original.style.getPropertyPriority('display'),'important');
 assert.equal(original.firstChild,link);
 menus.Reclaim();
 const controls=roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 Array.from(controls.querySelectorAll('button')).find(b=>b.textContent==='This site').click();
 choose(controls,'off');
 assert.equal(count(),0);
 assert.equal(d.querySelector('#overlap').style.display,'');
 assert.equal(d.querySelector('#late').style.display,'');
 w.close();
 delete settings[cache];delete settings[mode];
 console.log('PASS EasyList populated ads, overlap, nesting, protected areas, size, late loads and restoration');
}

async function sessionStats(){
 const cache='reclaim-easylist-v1',mode='reclaim-placement:x.com';
 settings[mode]='restore';
 settings[cache]={list:{version:'1234567890abcdef',groups:{'x.com':['.paid']}}};
 const {d,w,menus,roots}=setup('<main><div class="paid">Private ad text</div><form><div class="paid">Private input</div></form></main>','https://x.com/home');
 const tick=()=>new Promise(resolve=>setTimeout(resolve,410));
 const main=d.querySelector('main'),first=main.firstChild;
 await run(w,source);
 await tick();
 menus.Reclaim();
 const dialog=roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 Array.from(dialog.querySelectorAll('button')).find(b=>b.textContent==='This site').click();
 const stats=()=>dialog.querySelector('#session-stats');
 const counts=()=>[...stats().querySelectorAll('strong')].map(el=>Number(el.textContent));
 assert(!stats().open);
 stats().open=true;
 assert.deepEqual(counts(),[2,1,1,0,0,0]);
 assert(stats().textContent.includes('Protected page content'));
 assert(!stats().textContent.includes('Private'));
 first.firstChild.textContent='Updated';
 await tick();
 assert.deepEqual(counts(),[2,1,1,0,0,0]);
 first.previousElementSibling.remove();
 await tick();
 assert.deepEqual(counts(),[2,1,1,0,0,1]);
 assert(first.previousElementSibling.hasAttribute('data-reclaim-sponsored'));
 first.remove();
 main.insertAdjacentHTML('beforeend','<div class="paid">New post</div>');
 await tick();
 assert(stats().open);
 assert.deepEqual(counts(),[3,2,1,1,0,1]);
 main.lastChild.className='regular';
 await tick();
 assert.deepEqual(counts(),[3,2,1,1,1,1]);
 choose(dialog,'off');
 assert.deepEqual(counts(),[3,2,1,1,1,1]);
 w.close();
 delete settings[cache];delete settings[mode];
 console.log('PASS session counters, skip deduplication, card loss, scrolling, recycled slots and pause');
}

async function appearanceTests(){
 const old=settings['reading-cards-v1'];
 settings['reading-cards-v1']={theme:'light',cycle:0,placement:'restore'};
 const open=async()=>{
  const p=setup('<div class="ad-slot"></div>','https://themes.example.org/');
  await run(p.w,source);p.menus.Reclaim();
  const dialog=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
  const click=text=>Array.from(dialog.querySelectorAll('button')).find(b=>b.textContent===text).click();
  click('Display');click('Customize cards');
  const field=id=>dialog.querySelector('#'+id);
  const change=(id,value)=>{const input=field(id);input.value=value;(input.oninput||input.onchange)()};
  const css=host=>Array.from(p.roots.find(r=>r.host===host).querySelectorAll('style')).at(-1).textContent;
  return {...p,click,field,change,preview:()=>css(field('appearance-sample')),live:()=>css(p.d.querySelector('[data-fit]')),dialog};
 };
 const a=await open();
 assert.equal(a.field('preset').value,'Editorial');
 assert(a.field('style-transparent').checked);
 assert.equal(a.live(),'article{background:transparent}');
 for(const preset of ['Midnight','Sepia','Forest','Minimal','Terminal']){
  a.change('preset',preset);assert(a.preview().includes(a.field('color-paper').value));
 }
 assert(a.preview().includes('monospace'));
 a.change('color-paper','#325432');a.change('color-ink','#325432');
 assert.match(a.dialog.querySelector('.sample output').textContent,/Low contrast/);
 a.change('color-ink','#ffffff');
 a.change('color-accent','#f2f2f2');
 assert.equal(a.dialog.querySelector('.sample output').textContent,'');
 a.change('style-size','115');a.change('style-padding','22');a.change('style-leading','150');
 for(const [key,name] of [['palatino','Palatino'],['times','"Times New Roman"'],['verdana','Verdana']]){
  a.change('typeface',key);assert(a.preview().includes('p{font-family:'+name));
 }
 assert.equal(a.field('typeface').closest('details').querySelector('summary').textContent,'Body');
 assert.equal(a.field('typeface').options.length,6);
 a.change('typeface','sans');
 a.change('style-headerFont','verdana');a.change('style-footerFont','palatino');
 assert(a.preview().includes('header{font-family:Verdana'));
 assert(a.preview().includes('footer{font-family:Palatino'));
 a.click('Dark');a.change('color-paper','#101820');
 assert(a.preview().includes('#101820'));
 a.click('Light');assert.equal(a.field('color-paper').value,'#325432');
 const sample=a.roots.find(r=>r.host===a.field('appearance-sample'));
 assert.deepEqual(Array.from(a.dialog.querySelectorAll('.studio details summary'),s=>s.textContent),['Header','Body','Footer','Borders & spacing']);
 a.change('color-headerInk','#ffffff');a.change('color-headerPaper','#102030');
 a.change('color-footerPaper','#ffffee');a.change('color-footerInk','#110011');
 a.change('style-headerSize','15');a.change('style-footerSize','14');a.change('style-weight','700');
 a.change('style-button','pill');a.change('style-align','center');
 for(const key of ['uppercase','bold','italic','divider','transparent'])a.field('style-'+key).click();
 assert.equal(sample.querySelector('header span').textContent,'Readwise');
 for(const css of ['background:transparent','text-align:center;font-style:italic;font-weight:700','border-radius:99px','font-size:15px','font-size:14px','border-top:1px solid','header{color:#ffffff;background:transparent','footer{color:#110011;background:transparent'])assert(a.preview().includes(css),css);
 assert(!a.preview().includes('footer.credits{background:'));
 for(const id of ['paper','headerPaper','footerPaper'])assert(a.field('color-'+id).disabled);
 a.click('Weather');
 const clearWeather=a.roots.findLast(r=>r.querySelector('section.compact'));
 assert(clearWeather.querySelector('style').textContent.includes('--paper:transparent'));
 assert(!clearWeather.querySelector('style').textContent.includes('footer.credits{background:'));
 assert(clearWeather.querySelector('footer.credits a'));
 a.click('Reading');
 a.field('style-showLabel').click();assert(sample.querySelector('header span').hidden);
 assert(!sample.querySelector('header button:last-child').hidden);
 a.field('style-showTitle').click();assert.equal(sample.querySelector('footer').textContent,'William Shakespeare');
 a.field('style-showAuthor').click();assert(sample.querySelector('footer').hidden);
 a.field('style-transparent').click();
 assert(a.preview().includes('#102030')&&a.preview().includes('#ffffee'));
 a.click('Weather');
 const weather=a.roots.findLast(r=>r.querySelector('section.compact'));
 assert(weather.querySelector('style').textContent.includes('--paper:#325432'));
 assert(weather.querySelector('style').textContent.includes('header{font-family:Verdana'));
 assert(weather.querySelector('footer.credits a'));assert(!weather.querySelector('header').hidden);
 assert.equal(a.live(),'article{background:transparent}');
 a.field('preset-name').value='My greens';a.click('Save preset');
 a.click('Apply appearance');
 assert(a.live().includes('#325432'));assert(a.live().includes('line-height:1.5'));
 assert(a.live().includes('padding:22px'));assert(a.live().includes('1.15'));
 assert.equal(settings['reading-cards-v1'].placement,'restore');
 a.w.close();
 const wiki=setup('<div class="ad-slot"></div>','https://wiki.example.org/');
 const send=wiki.runtime.sendMessage;
 wiki.runtime.sendMessage=async msg=>msg.type==='feed'?{value:{rows:[{kind:'wikipedia',title:'Topic',by:'Wikipedia contributors',body:'Example',url:'https://en.wikipedia.org/wiki/Topic'}]}}:send(msg);
 await run(wiki.w,source);
 const root=wiki.roots.find(r=>r.host.hasAttribute('data-fit'));
 assert.equal(root.querySelectorAll('footer.credits a').length,2);
 assert(!root.querySelector('footer').hidden);assert(root.querySelector('header').hidden);
 wiki.w.close();
 const b=await open();
 assert.equal(b.field('style-headerFont').value,'verdana');assert.equal(b.field('style-footerFont').value,'palatino');
 assert.equal(b.field('style-showTitle').checked,false);assert.equal(b.field('style-button').value,'pill');
 assert.equal(b.field('preset').selectedOptions[0].textContent,'My greens');
 assert(b.live().includes('#325432'));
 b.change('preset','Forest');b.click('← Display');assert(b.live().includes('#325432'));
 b.click('Customize cards');b.click('Reset appearance');b.click('Apply appearance');
 assert.equal(b.live(),'article{background:transparent}');assert.equal(settings['reading-cards-v1'].savedThemes.length,1);
 b.click('Customize cards');b.change('preset','saved-0');b.click('Delete preset');
 assert.equal(settings['reading-cards-v1'].savedThemes.length,0);
 b.w.close();
 settings['reading-cards-v1']={theme:'auto',cycle:0,placement:'restore'};
 for(const [bg,ink] of [['#212121','rgb(175, 215, 198)'],['#ffffff','rgb(56, 103, 91)']]){
  const site=setup('<div style="background-color:'+bg+'"><div class="ad-slot"></div></div>');
  const fallback=site.runtime.sendMessage;
  site.runtime.sendMessage=async m=>m.type==='feed'?{value:{rows:[{kind:'history',body:'Event',by:'Wikipedia',url:'https://en.wikipedia.org/wiki/Event'}]}}:fallback(m);
  await run(site.w,source);
  const root=site.roots.find(r=>r.host.hasAttribute('data-fit'));
  assert.equal(root.querySelector('footer').style.color,ink);
  assert.equal(root.querySelectorAll('footer.credits a').length,2);
  assert.equal(root.querySelector('article').style.background,'');
  site.w.close();
 }
 settings['reading-cards-v1']=old;
 console.log('PASS presets, preview, contrast, palettes, weather, typography, persistence, cancellation and reset');
}
