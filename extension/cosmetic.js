// Shared by the importer and the content script. Accept only a bounded subset
// of cosmetic CSS. No escapes, URLs, arbitrary pseudos, scriptlets or actions.
export function cosmeticTarget(rule){
 if(typeof rule!=='string'||rule.length>256)return;
 const simple=/^[.#][a-zA-Z_][\w-]{0,79}$/;
 const hint=/(?:^|[^a-z0-9])(?:ads?|adunit|adslot|advert(?:isement|ising)|adsbygoogle|sponsored|dfp|gpt)(?:[^a-z0-9]|$)/i;
 if(simple.test(rule))return hint.test(rule.slice(1))?rule:null;
 const parts=rule.split(':has(');
 if(parts.length>2||!hint.test(rule)&&!rule.includes('[data-testid="placementTracking"]'))return;
 // Match up to five descendant/child compounds and one terminal :has().
 function chain(text){
  const compounds=text.split(/ *> *| +/);
  if(compounds.length>5)return;
  let anchor;
  for(const compound of compounds){
   if(!compound)return;
   const tag=/^(div|aside|section|ins|span|li|ul|article|main|header|footer)(?=$|[.#\[])/.exec(compound);
   let rest=compound.slice(tag?.[0].length||0);
   anchor=null;
   for(let i=0;rest&&i<5;i++){
    const part=/^(?:[.#][a-zA-Z_][\w-]{0,79}|\[(id|class|data-[a-z0-9_-]{1,64}|aria-label|role)(?:[*^$~]?="[\w .:-]{1,96}")?\])/.exec(rest);
    if(!part)return;
    if(!part[1])anchor=part[0];
    else if(!anchor||anchor==='[class]'||anchor==='[id]')anchor='['+part[1]+']';
    rest=rest.slice(part[0].length);
   }
   if(rest)return;
  }
  return anchor;
 }
 if(parts.length===2&&(!parts[1].endsWith(')')||!chain(parts[1].slice(0,-1).replace(/^> */,''))))return;
 const key=chain(parts[0]);
 // Don't index every element with an id or class for broad presence tests.
 if(key==='[class]'||key==='[id]'){
  if(!/\[(?:class|id)[*^$~]?="[^"]+"\]$/.test(parts[0]))return;
 }
 return key;
}
