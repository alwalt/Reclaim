// Deterministic visibility, page rollover and progress checks. No real requests.
const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const firefox=process.argv[2]==='firefox';
const folder=firefox?'dist/Reclaim-Firefox/':'dist/Reclaim/';
const source=fs.readFileSync(folder+'content.js','utf8');
const manifest=JSON.parse(fs.readFileSync(folder+'manifest.json','utf8'));
const deck={page:0,cycle:0,library:'0123456789abcdef',total:21,seen:[]};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function open(review=false){
 const w=new JSDOM('<main><div data-ad-slot></div></main>',{
  runScripts:'outside-only',url:'https://www.example.org/private',pretendToBeVisual:true
 }).window;
 const d=w.document,roots=[],timers=new Map(),observed=new Set();
 let now=0,id=0,observer,focused=true,rotate;
 w.setInterval=(fn,ms)=>{if(ms===30000)rotate=fn;return ++id};
 d.hasFocus=()=>focused;
 w.HTMLElement.prototype.getBoundingClientRect=()=>({width:600,height:200,top:0,bottom:200});
 const attach=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opts){const r=attach.call(this,opts);roots.push(r);return r};
 w.setTimeout=(fn,ms)=>{timers.set(++id,{fn,due:now+ms});return id};
 w.clearTimeout=i=>timers.delete(i);
 w.IntersectionObserver=class{
  constructor(cb){observer=cb}
  observe(host){observed.add(host)}
  unobserve(host){observed.delete(host)}
 };
 const runtime={getManifest:()=>manifest,getURL:path=>'moz-extension://test/'+path,onMessage:{addListener(){}},
  async sendMessage(msg){
   if(msg.type==='markers')return {value:null};
   if(msg.type==='seen'){
    deck.seen.push(msg.index);
    if(deck.seen.length===Math.min(20,deck.total-20*deck.page)){
     if(deck.page){deck.page=0;deck.cycle++}else deck.page++;
     deck.seen=[];
    }
    return {value:true};
   }
   if(msg.type!=='feed')throw Error('Unexpected message');
   const rows=Array.from({length:deck.page?1:20},(_,i)=>({kind:'highlight',title:'Book',by:'Writer',body:'Quote '+(deck.page*20+i)}));
   if(review){
    rows.unshift({kind:'history',body:'History'});
    return {value:{deck:{...structuredClone(deck),review:{active:true,count:0,total:21}},rows,
     policy:{mix:'weighted',weights:{highlight:1,history:10}}}};
   }
   return {value:{deck:structuredClone(deck),rows,policy:{mix:'weighted',weights:{highlight:1}}}};
  }};
 w[firefox?'browser':'chrome']={runtime,storage:{local:{get:async()=>review?{'reading-cards-v1':{cycle:30}}:{}},onChanged:{addListener(){}}}};
 await w.eval(source);
 await settle();
 const article=roots.find(r=>r.host.isConnected).querySelector('article');
 return {
  ratio(n){observer([...observed].map(target=>({target,isIntersecting:n>0,intersectionRatio:n})))},
  tick(ms){now+=ms;for(const [i,t] of timers)if(t.due<=now){timers.delete(i);t.fn()}},
  focus(v){focused=v;w.dispatchEvent(new w.Event(v?'focus':'blur'))},
  hidden(v){Object.defineProperty(d,'hidden',{configurable:true,value:v});d.dispatchEvent(new w.Event('visibilitychange'))},
  rotate:()=>rotate(),label:()=>article.querySelector('header span').textContent,
  text:()=>article.querySelector('p').textContent,
  previous:()=>article.querySelector('header button').click(),
  canGoBack:()=>!article.querySelector('header button').hidden,
  next:()=>article.querySelector('header button:last-child').click(),close:()=>w.close()
 };
}
(async()=>{
let p=await open();
const first=p.text();
p.tick(5000);assert.equal(deck.seen.length,0);
p.ratio(.49);p.tick(4000);assert.equal(deck.seen.length,0);
p.ratio(.5);p.tick(2999);p.ratio(.1);p.tick(5000);assert.equal(deck.seen.length,0);
p.ratio(1);p.tick(2000);p.focus(false);p.tick(4000);assert.equal(deck.seen.length,0);
p.focus(true);p.tick(2000);p.hidden(true);p.tick(4000);assert.equal(deck.seen.length,0);
p.hidden(false);p.tick(2999);assert.equal(deck.seen.length,0);
p.tick(1);await settle();assert.equal(deck.seen.length,1);
assert.equal(p.text(),first);
p.close();p=await open();
const seen=new Set([first]);
for(let i=1;i<=20;i++){
 assert(!seen.has(p.text()),p.text());seen.add(p.text());p.next();await settle();
}
assert.equal(seen.size,21);
assert.equal(deck.cycle,1);assert.equal(deck.page,0);
p.close();p=await open();
const trail=[p.text()];
for(let i=0;i<12;i++){p.next();await settle();trail.push(p.text())}
for(let i=11;i>=2;i--){assert(p.canGoBack());p.previous();assert.equal(p.text(),trail[i])}
assert(!p.canGoBack());
p.ratio(1);p.tick(5000);await settle();
for(let i=3;i<=12;i++){p.next();assert.equal(p.text(),trail[i])}
assert.equal(deck.seen.length,12);p.close();deck.seen=[];
console.log('PASS ten-card history limit and shuffle progress while rereading');
p=await open(true);
assert.match(p.label(),/DAILY REVIEW/);
const initial=p.text();assert(!p.canGoBack());
p.ratio(1);p.tick(31000);p.rotate();await settle();
assert.equal(p.text(),initial);assert.equal(deck.seen.length,0);
p.next();await settle();assert.equal(deck.seen.length,1);assert.notEqual(p.text(),initial);
const second=p.text();
p.next();await settle();const third=p.text();assert.equal(deck.seen.length,2);
p.previous();assert.equal(p.text(),second);p.previous();assert.equal(p.text(),initial);
assert(!p.canGoBack());p.ratio(1);p.tick(31000);p.rotate();await settle();
assert.equal(p.text(),initial);
p.next();assert.equal(p.text(),second);p.next();assert.equal(p.text(),third);
assert.equal(deck.seen.length,2);
p.close();
console.log('PASS Daily Review first with a weighted feed, passive visibility, rotation and manual Next');
console.log('PASS visibility threshold, continuous dwell, background, focus, manual Next, reload, weighted queue and reshuffle');
})().catch(e=>{console.error(e);process.exit(1)});
