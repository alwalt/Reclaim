function mountStudy(host,call,onChange=()=>{}){
 const root=host.attachShadow({mode:'closed'});
 const make=(tag,parent,text='')=>{
  const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
 };
 make('style',root,`
 :host{color-scheme:light dark}
 article{box-sizing:border-box;max-width:100%;height:100%;overflow:auto;padding:18px 22px;background:#183c34;color:#fffdf4;border-radius:14px;font:15px/1.4 system-ui,sans-serif;text-align:left;overflow-wrap:anywhere}
 small{color:#bddccc;text-transform:uppercase;letter-spacing:.11em;font-weight:650}
 p{font:22px/1.35 Georgia,serif;white-space:pre-wrap;margin:14px 0}
 canvas{display:block;max-width:100%;max-height:220px;width:auto;height:auto;margin:10px auto;background:white;border-radius:6px}
 p+p{border-top:1px solid #74968a;padding-top:12px;color:#d8edda}
 div{display:flex;gap:8px;flex-wrap:wrap}
 button{font:600 14px system-ui;border:1px solid #779789;border-radius:8px;background:none;color:inherit;padding:8px 12px;cursor:pointer}
 button:first-child,button:hover{background:#e4efda;color:#143a31}
 progress{display:block;height:4px;margin:14px 0;width:100%;accent-color:#c1eabf;border:0;background:#4a6c60;appearance:none}
 progress::-webkit-progress-bar{background:#4a6c60}
 progress::-webkit-progress-value{background:#c1eabf}
 progress::-moz-progress-bar{background:#c1eabf}
 `);
 const panel=make('article',root,'Loading question…');
 panel.setAttribute('aria-live','polite');
 let current,visible=false,busy=false,dead=false,spent=0,start=null,tick,bar,shown=false;
 function pause(){
  if(start!==null)spent+=performance.now()-start;
  start=null;clearInterval(tick);
 }
 function update(){
  if(!bar)return;
  bar.value=Math.max(0,bar.max-spent-(start===null?0:performance.now()-start));
  if(!bar.value){clearInterval(tick);if(current.auto)answer()}
 }
 function resume(){
  if(!current||dead||shown||!visible||document.hidden||!document.hasFocus()){pause();return}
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
  pause();shown=true;
  bar?.remove();panel.lastElementChild.remove();
  side(current.back,current.backImage);
  const row=make('div',panel);
  ['Again','Hard','Good','Easy'].forEach((label,i)=>button(row,label+' · '+current.intervals[i],()=>send('studyGrade',i+1)));
  button(row,'Skip',()=>send('studySkip'));
  row.firstChild.focus({preventScroll:true});
 }
 function show(view){
  if(dead)return;
  if(view&&view.token===current?.token){resume();return}
  pause();current=view;shown=false;spent=0;bar=null;
  panel.replaceChildren();
  if(!view){make('p',panel,'No more cards in this round.');button(panel,'Check again',sync);return}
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
   const result=await call(type,{token:current?.token,elapsed:Math.min(3600,Math.round(spent/1000)),rating});
   show(type==='studyCard'?result:result?.stale?await call('studyCard'):result.view);
   if(type!=='studyCard')onChange();
  }catch{
   current=null;panel.textContent='Study unavailable. ';
   button(panel,'Retry',sync);
  }finally{busy=false}
 }
 function sync(){if(!dead&&!busy)send('studyCard')}
 sync();
 return {host,advance(){},draw(){if(!busy&&current)sync()},resetHistory(){},destroy(){
  dead=true;pause();observer.disconnect();
  window.removeEventListener('focus',sync);window.removeEventListener('blur',pause);
  document.removeEventListener('visibilitychange',resume);
 }};
}
