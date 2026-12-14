const {JSDOM, VirtualConsole}=require('jsdom');
const assert=require('node:assert/strict'),fs=require('fs');
const source=require('./fixture.cjs').script;
const html=fs.readFileSync('demo/index.html','utf8');
const settings={'reading-cards-v1':{sources:{local:true},lines:'First\nSecond',weatherMode:'off',unit:'F',place:''}};
function setup(markup,url='https://example.org/sample'){
 const w=new JSDOM(markup,{url,runScripts:'outside-only',virtualConsole:new VirtualConsole()}).window;
 const d=w.document,roots=[],menus={},requests=[];
 const orig=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opts){const root=orig.call(this,opts);roots.push(root);return root};
 w.HTMLElement.prototype.getBoundingClientRect=function(){return this.closest('[hidden]')?{width:0,height:0}:{width:600,height:175}};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose()};
 w.GM_getValue=(k,v)=>settings[k]??v;w.GM_setValue=(k,v)=>settings[k]=v;
 w.GM_registerMenuCommand=(k,fn)=>menus[k]=fn;
 w.GM_xmlhttpRequest=req=>{
  requests.push(req);
  req.onload({status:200,responseText:JSON.stringify({day:'2026-12-13',policy:{weather:false},
   cards:['First','Second'].map(body=>({kind:'history',body,title:'History',by:'Example'}))})});
 };
 return {w,d,roots,menus,requests};
}
(async()=>{
 const sample=setup(html);
 sample.w.eval(sample.d.querySelector('script').textContent);
 assert.equal(sample.d.querySelectorAll('[data-fit]').length,3);
 assert.equal(sample.roots[0].querySelector('header span').textContent,'READWISE');
 assert.equal(sample.roots[0].querySelector('button').textContent,'Next →');
 sample.roots[0].querySelector('button').click();
 assert.equal(sample.roots.at(-1).querySelector('header button').textContent,'Next →');
 assert(sample.roots.at(-1).querySelector('.hours'));
 sample.d.querySelector('#empty').click();assert.equal(sample.d.querySelectorAll('[data-fit]').length,0);
 sample.d.querySelector('#kind').selectedIndex=3;
 sample.d.querySelector('#cards').click();assert.equal(sample.roots.at(-3).querySelector('header span').textContent,'ON THIS DAY');
 sample.w.close();
 const p=setup('<main><div class="ad-slot">Keep this</div><form><div data-ad-slot></div></form><div contenteditable><div class="ad-container"></div></div></main>');
 p.w.eval(source);assert.equal(p.requests.length,0);assert.equal(p.roots.length,0);
 const late=p.d.createElement('div');late.id='div-gpt-ad-42';p.d.body.append(late);
 await new Promise(r=>setTimeout(r,400));assert.equal(p.requests.length,1);assert(late.querySelector('[data-fit]'));
 late.append('Real content');await new Promise(r=>setTimeout(r,400));assert.equal(late.children.length,0);
 assert.deepEqual(Object.keys(p.menus),['Reclaim']);p.menus.Reclaim();
 const menu=p.roots.find(r=>r.querySelector('dialog')).querySelector('dialog');
 const click=label=>Array.from(menu.querySelectorAll('button')).find(b=>b.textContent===label).click();
 click('This site');click('Restore collapsed ads');
 assert.equal(settings['reclaim-placement:example.org'],'restore');
 click('Pause on this site');assert.equal(menu.open,false);
 assert.deepEqual(Object.keys(p.menus),['Reclaim']);p.w.close();
 const paused=setup('<div class="ad-slot"></div>');paused.w.eval(source);
 assert.equal(paused.requests.length,0);assert.equal(paused.roots.length,0);assert.deepEqual(Object.keys(paused.menus),['Reclaim']);
 paused.menus.Reclaim();assert(paused.roots[0].querySelector('dialog').textContent.includes('Resume and reload'));paused.w.close();
 const other=setup(fs.readFileSync('server/preview.html','utf8'),'http://127.0.0.1:8080/preview');
 other.w.eval(source);assert.equal(other.d.querySelectorAll('[data-fit]').length,3);
 other.w.close();
 const banner=`<div class="ad-container" style="position:relative">
  <div style="display:none" id="top_center-frontpage_1024"></div>
  <div style="height:90px;width:728px">Advertisement</div>
  <style>@media (min-width:1024px){.ad-container{display:flex}}</style></div>`;
 const yahoo=setup(banner+banner.replace('Advertisement','Top stories')+
  banner.replace('Advertisement','<img src="creative.png">Advertisement')+
  banner.replace('top_center-frontpage_1024','news')+'<div hidden>'+banner+'</div>','https://www.yahoo.com/');
 yahoo.w.eval(source);
 const slot=yahoo.d.querySelector('.ad-container');
 assert(slot.querySelector('[data-fit]'));
 assert.equal(yahoo.d.querySelectorAll('[data-fit]').length,1);
 slot.firstElementChild.append(yahoo.d.createElement('iframe'));
 await new Promise(r=>setTimeout(r,400));
 assert(!slot.querySelector('[data-fit]'));assert(slot.querySelector('iframe'));
 slot.firstElementChild.replaceChildren();
 await new Promise(r=>setTimeout(r,400));
 assert(slot.querySelector('[data-fit]'));
 yahoo.w.close();
 const railMarkup=`<div class="cls-ad-rail ad-container"><div>
  <div class="mb-3 flex" id="sda-LREC3-iframe_1024"></div>
  <div class="flex size-full" style="height:600px;width:300px">Advertisement</div></div>
  <div><div id="sda-LREC4-iframe_1024"></div><span></span></div></div>`;
 const rail=setup(railMarkup+'<div class="sidebar-ad"></div><div class="ad-slot">Story</div><a href="/private">Account</a>','https://www.yahoo.com/?secret=private');
 const mount=rail.d.getElementById('sda-LREC3-iframe_1024'),label=mount.nextElementSibling;
 label.getBoundingClientRect=()=>({left:2,top:3,width:300,height:600});
 rail.w.eval(source);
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
 assert(!label.querySelector('[data-fit]'));assert(mount.querySelector('iframe'));rail.w.close();
 const otherRail=setup(railMarkup,'https://elsewhere.org/');otherRail.w.eval(source);
 assert(!otherRail.d.querySelector('[data-fit]'));otherRail.w.close();
 console.log('PASS rail placement, picker, rule copying, private URL omission, Escape and late ads');
 const elsewhere=setup(banner,'https://notyahoo.com/');
 elsewhere.w.eval(source);assert(!elsewhere.d.querySelector('[data-fit]'));elsewhere.w.close();
 // Exercise custom contributions without shipping test domains to users.
 const custom=source.replace(/const placementRules=(.+);/,(_,json)=>{
  const list=JSON.parse(json);
  list.sites['example.net']=['div[data-promo-space]'];
  list.exceptions['news.example.net']=['div.ad-slot'];
  list.exceptions['disabled.yahoo.com']=list.sites['yahoo.com'];
  return 'const placementRules='+JSON.stringify(list)+';';
 });
 const disabled=setup(banner,'https://disabled.yahoo.com/');
 disabled.w.eval(custom);assert(!disabled.d.querySelector('[data-fit]'));disabled.w.close();
 const markup='<div class="ad-slot"></div><div id="new"></div><div class="ad-banner"></div>';
 const news=setup(markup,'https://m.news.example.net/');
 news.w.eval(custom);
 assert(!news.d.querySelector('.ad-slot [data-fit]'));
 assert(news.d.querySelector('.ad-banner [data-fit]'));
 news.d.querySelector('#new').setAttribute('data-promo-space','');
 await new Promise(r=>setTimeout(r,400));
 assert(news.d.querySelector('#new [data-fit]'));news.w.close();
 const sibling=setup(markup,'https://sports.example.net/');
 sibling.w.eval(custom);assert(sibling.d.querySelector('.ad-slot [data-fit]'));sibling.w.close();
 console.log('PASS domain rules, inherited exceptions and new marker attributes');
 console.log('PASS Yahoo placeholder, hidden variants, late iframe, refill and domain isolation');
 console.log('PASS sample controls, dynamic placement, protected areas, per-host pause, no unnecessary requests, live fixture');
})().catch(e=>{console.error(e);process.exit(1)});
