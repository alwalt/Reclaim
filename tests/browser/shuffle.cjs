// Deterministic visibility, page rollover and progress checks. No real requests.
const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const source=require('./fixture.cjs').script;
const store={},requests=[];
const feed=source.match(/const feedKey='([^']+)'/)[1];
const state=()=>store[Object.keys(store).find(k=>k.includes('-shuffle-'))];
function open(){
 const w=new JSDOM('<main><div data-ad-slot></div></main>',{
  runScripts:'outside-only',url:'https://www.example.org/private',pretendToBeVisual:true
 }).window;
 const d=w.document,roots=[],timers=new Map(),observed=new Set();
 let now=0,id=0,observer,focused=true;
 d.hasFocus=()=>focused;
 w.HTMLElement.prototype.getBoundingClientRect=()=>({width:600,height:200,top:0,bottom:200});
 const attach=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opts){const r=attach.call(this,opts);roots.push(r);return r};
 w.GM_getValue=(k,v)=>structuredClone(store[k]??v);
 w.GM_setValue=(k,v)=>{store[k]=structuredClone(v)};
 w.GM_registerMenuCommand=()=>{};
 w.setTimeout=(fn,ms)=>{timers.set(++id,{fn,due:now+ms});return id};
 w.clearTimeout=i=>timers.delete(i);
 w.IntersectionObserver=class{
  constructor(cb){observer=cb}
  observe(host){observed.add(host)}
  unobserve(host){observed.delete(host)}
 };
 w.GM_xmlhttpRequest=req=>{
  requests.push(req);
  const url=new URL(req.url),page=Number(url.searchParams.get('page')),cycle=Number(url.searchParams.get('cycle'));
  const shuffle={page,cycle,library:'0123456789abcdef',total:21};
  const cards=Array.from({length:page===0?20:1},(_,i)=>({kind:'highlight',title:'Book',by:'Writer',body:'Quote '+(page*20+i)}));
  req.onload({status:200,responseText:JSON.stringify({day:'2026-12-13',version:page+'-'+cycle,
   shuffle,cards,policy:{mix:'weighted',weights:{highlight:1}}})});
 };
 w.eval(source);
 const article=roots.find(r=>r.host.isConnected).querySelector('article');
 return {
  ratio(n){observer([...observed].map(target=>({target,isIntersecting:n>0,intersectionRatio:n})))},
  tick(ms){now+=ms;for(const [i,t] of timers)if(t.due<=now){timers.delete(i);t.fn()}},
  focus(v){focused=v;w.dispatchEvent(new w.Event(v?'focus':'blur'))},
  hidden(v){Object.defineProperty(d,'hidden',{configurable:true,value:v});d.dispatchEvent(new w.Event('visibilitychange'))},
  text:()=>article.querySelector('p').textContent,
  next:()=>article.querySelector('button').click(),close:()=>w.close()
 };
}
let p=open();
const first=p.text();
p.tick(5000);assert.equal(state().seen.length,0);
p.ratio(.49);p.tick(4000);assert.equal(state().seen.length,0);
p.ratio(.5);p.tick(2999);p.ratio(.1);p.tick(5000);assert.equal(state().seen.length,0);
p.ratio(1);p.tick(2000);p.focus(false);p.tick(4000);assert.equal(state().seen.length,0);
p.focus(true);p.tick(2000);p.hidden(true);p.tick(4000);assert.equal(state().seen.length,0);
p.hidden(false);p.tick(2999);assert.equal(state().seen.length,0);
p.tick(1);assert.equal(state().seen.length,1);
assert.equal(p.text(),first);
p.close();p=open();
const seen=new Set([first]);
for(let i=1;i<=20;i++){
 assert(!seen.has(p.text()),p.text());seen.add(p.text());p.next();
}
assert.equal(seen.size,21);
assert.equal(state().cycle,1);assert.equal(state().page,0);
assert.equal(requests.length,3);
assert.equal(store[feed].rows.length,20);
for(const req of requests){
 assert.equal(req.method,'GET');assert(req.anonymous&&!req.headers);
 assert(!req.url.includes('example.org')&&!req.url.includes('seen'));
}
p.close();
console.log('PASS visibility threshold, continuous dwell, background, focus, manual Next, reload, weighted queue and reshuffle');
