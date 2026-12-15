// Shared by the importer and content script. Parse inert selectors only.
// Index the rightmost container, never a class inside :not() or :has().
export function cosmeticTarget(rule,details=false){
 if(typeof rule!=='string'||!rule.length||rule.length>512)return;
 if(/^[.#][a-zA-Z_][\w-]{0,127}$/.test(rule))return details?{key:rule,target:rule,attrs:[]}:rule;
 const attrs=new Set();
 let has=false;
 function chain(text,depth=0){
  let target,key,needle;
  for(let i=0;i<8;i++){
   const start=text;
   const tag=/^[a-zA-Z][\w-]*/.exec(text)?.[0]||'';
   text=text.slice(tag.length);
   key=null;needle=null;
   for(let j=0;j<10&&text;j++){
    const token=/^[.#][a-zA-Z_][\w-]{0,127}/.exec(text);
    if(token){
     key=token[0];needle=null;text=text.slice(key.length);continue;
    }
    const attr=/^\[([a-zA-Z_][\w-]{0,79})(?:[*^$~|]?=(?:"([^"\\\r\n]+)"|'([^'\\\r\n]+)'|([\w-]+))(?: [is])?)?\]/.exec(text);
    if(attr){
     const name=attr[1].toLowerCase();
     if(/^on|^data-reclaim/.test(name))return;
     attrs.add(name);
     if(!key||key==='[class]'||key==='[id]'){
      key='['+name+']';
      needle=/ i\]$/.test(attr[0])?null:attr[2]||attr[3]||attr[4];
     }
     text=text.slice(attr[0].length);continue;
    }
    const position=/^:(?:(?:first|last|only)-(?:child|of-type)|nth-(?:last-)?(?:child|of-type)\((?:odd|even|\d{1,5})\))/.exec(text);
    if(position){text=text.slice(position[0].length);continue}
    if(!depth){
     const test=/^:(not|is)\(([^()]+)\)/.exec(text);
     if(test){
      const options=test[2].split(',');
      if(options.length>8||!options.every(s=>chain(s.trim(),1)))return;
      text=text.slice(test[0].length);continue;
     }
     if(text.startsWith(':has(')&&text.endsWith(')')){
      if(!chain(text.slice(5,-1).trim().replace(/^> */,''),1))return;
      has=true;
      break;
     }
    }
    break;
   }
   if(start===text)return;
   target=start.slice(0,start.length-text.length);
   if(!text||has){
    if(depth)return true;
    if(tag&&!/^(div|section|aside|ins)$/i.test(tag))return;
    if(!key||['[href]','[src]','[action]'].includes(key)||(!needle&&(key==='[class]'||key==='[id]')))return;
    return details?{key,target,needle,has,attrs:[...attrs]}:key;
   }
   const join=/^(?: *> *| +)/.exec(text);
   if(!join)return;
   text=text.slice(join[0].length);
  }
 }
 return chain(rule);
}
