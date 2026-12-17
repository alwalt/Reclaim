// One focused, visible question owns the countdown in each document.
const studyTimers=new Set();
function mountStudy(host,call,onChange=()=>{},appearance=null,mixed=false){
 const root=host.attachShadow({mode:'closed'});
 const make=(tag,parent,text='')=>{
  const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
 };
 make('style',root,`
 :host{display:block;min-width:0;color-scheme:light dark}
 article{box-sizing:border-box;max-width:100%;height:100%;overflow:auto;padding:18px 22px;background:var(--paper);color:var(--ink);border-block:1px solid var(--edge);font:15px/1.4 system-ui,sans-serif;text-align:left;overflow-wrap:anywhere}
 small{color:var(--accent);text-transform:uppercase;letter-spacing:.11em;font-weight:650}
 p{font:22px/1.35 Georgia,serif;white-space:pre-wrap;margin:14px 0}
 canvas{display:block;max-width:100%;max-height:220px;width:auto;height:auto;margin:10px auto;background:white;border-radius:6px}
 p+p{border-top:1px solid var(--edge);padding-top:12px;color:var(--ink)}
 div{display:flex;gap:8px;flex-wrap:wrap}
 button{font:600 14px system-ui;border:1px solid var(--accent);border-radius:8px;background:none;color:inherit;padding:8px 12px;cursor:pointer}
 button:first-child,button:hover{background:var(--ink);color:var(--inverse)}
 progress{display:block;height:4px;margin:14px 0;width:100%;accent-color:var(--accent);border:0;background:var(--edge);appearance:none}
 progress::-webkit-progress-bar{background:var(--edge)}
 progress::-webkit-progress-value{background:var(--accent)}
 progress::-moz-progress-bar{background:var(--accent)}
 `);
 const panel=make('article',root,'Loading question…');
 panel.setAttribute('aria-live','polite');
 function paint(){
  const palette=appearance?.()||{paper:'transparent',ink:'#193a35',accent:'#38675b',edge:'#cad5ce',inverse:'#fff'};
  for(const [k,value] of Object.entries(palette))panel.style.setProperty('--'+k,value);
 }
 paint();
 let current,visible=false,busy=false,dead=false,spent=0,start=null,tick,bar,shown=false;
 function pause(){
  if(start!==null)spent+=performance.now()-start;
  start=null;clearInterval(tick);
 }
 function update(){
  if(!bar)return;
  bar.value=Math.max(0,bar.max-spent-(start===null?0:performance.now()-start));
  if(!bar.value){if(current.auto)answer();else release()}
 }
 function release(){
  pause();
  const owner=studyTimers.values().next().value===resume;
  studyTimers.delete(resume);
  if(owner)studyTimers.values().next().value?.();
 }
 function resume(){
  if(!current||dead||shown||!visible||document.hidden||!document.hasFocus()){release();return}
  if(bar&&!bar.value)return;
  studyTimers.add(resume);
  if(studyTimers.values().next().value!==resume)return;
  if(start!==null)return;
  start=performance.now();
  if(bar){tick=setInterval(update,100);update()}
 }
 const observer=new IntersectionObserver(([entry])=>{visible=entry.intersectionRatio>=.5;resume()},{threshold:[0,.5]});
 observer.observe(host);
 window.addEventListener('focus',sync);
 window.addEventListener('blur',pause);
 document.addEventListener('visibilitychange',resume);
 function button(row,label,fn){
  const b=make('button',row,label);b.type='button';
  b.onclick=e=>{e.stopPropagation();if(e.isTrusted&&!busy)fn()};
 }
 function side(text,image){
  const node=make('p',panel,text);
  if(!image)return;
  const canvas=make('canvas',node);
  canvas.setAttribute('aria-label','Anki card diagram');
  const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
  createImageBitmap(new Blob([bytes],{type:bytes[0]===71?'image/gif':'image/png'})).then(bitmap=>{
   canvas.width=bitmap.width;canvas.height=bitmap.height;
   canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
  }).catch(()=>canvas.replaceWith('Diagram unavailable'));
 }
 function answer(){
  if(shown||!current)return;
  shown=true;release();
  bar?.remove();panel.lastElementChild.remove();
  side(current.back,current.backImage);
  const row=make('div',panel);
  ['Again','Hard','Good','Easy'].forEach((label,i)=>button(row,label+' · '+current.intervals[i],()=>send('studyGrade',i+1)));
  button(row,'Skip',()=>send('studySkip'));
  if(!current.auto||bar?.value)row.firstChild.focus({preventScroll:true});
 }
 function show(view){
  if(dead)return;
  if(view&&view.token===current?.token){resume();return}
  pause();current=view;shown=false;spent=0;bar=null;
  panel.replaceChildren();
  if(!view){release();make('p',panel,'No more cards in this round.');button(panel,'Check again',sync);return}
  make('small',panel,'Study · '+view.name);
  side(view.front,view.frontImage);
  if(view.seconds){
   bar=make('progress',panel);bar.max=view.seconds*1000;bar.value=bar.max;
   bar.setAttribute('aria-label','Answer time remaining');
  }
  const row=make('div',panel);
  button(row,'Show answer',answer);button(row,'Skip',()=>send('studySkip'));
  panel.scrollTop=0;resume();
 }
 async function send(type,rating){
  if(dead||busy)return;
  busy=true;pause();
  try{
   const result=await call(type,{inline:!!appearance,mixed,token:current?.token,elapsed:Math.min(3600,Math.round(spent/1000)),rating});
   if(dead)return;
   if(mixed&&type!=='studyCard'&&!result.stale){onChange();return}
   show(type==='studyCard'?result:result?.stale?await call('studyCard',{inline:!!appearance}):result.view);
   if(type!=='studyCard')onChange();
  }catch{
   current=null;release();panel.textContent='Study unavailable. ';
   button(panel,'Retry',sync);
  }finally{busy=false}
 }
 function sync(){if(!dead&&!busy)send('studyCard')}
 sync();
 return {host,advance(){},draw(){paint();if(!busy&&current)sync()},resetHistory(){},destroy(){
  dead=true;release();observer.disconnect();
  window.removeEventListener('focus',sync);window.removeEventListener('blur',pause);
  document.removeEventListener('visibilitychange',resume);
 }};
}
