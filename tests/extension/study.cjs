const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),zlib=require('node:zlib');
const {zipSync}=require('../../extension/node_modules/fflate');
const init=require('../../extension/node_modules/sql.js');
const base=process.argv[2]==='firefox'?'dist/Reclaim-Firefox/':'dist/Reclaim/';
global.indexedDB=require('fake-indexeddb').indexedDB;
let listener;
const origin='moz-extension://local/';
const event={addListener(){}};
global.browser={runtime:{getURL:s=>origin+s,id:'test',onMessage:{addListener(f){listener=f}},
 onStartup:event,onInstalled:event},storage:{local:{set:async()=>{}}},alarms:{onAlarm:event},action:{onClicked:event}};
function send(type,data={},url=origin+'study.html'){
 return new Promise((resolve,reject)=>listener({type,...data},{url,id:'test'},r=>r.error?reject(Error(r.error)):resolve(r.value)));
}
async function run(){
 const SQL=await init();
 const ctx=vm.createContext({TextDecoder,TextEncoder,Uint8Array,ArrayBuffer,DataView,btoa,console,initSqlJs:async()=>SQL});
 ctx.self=ctx;
 ctx.importScripts=(...files)=>files.filter(f=>!f.startsWith('sql-')).forEach(f=>vm.runInContext(fs.readFileSync(base+f,'utf8'),ctx));
 vm.runInContext(fs.readFileSync(base+'import-worker.js','utf8'),ctx);
 async function parse(bytes){
  let result;
  ctx.postMessage=data=>result=structuredClone(data);
  await ctx.onmessage({data:new Blob([bytes])});
  return result;
 }
 assert.ok((await parse(zipSync({}))).error);
 const sample=new SQL.Database();
 sample.run("CREATE TABLE col(decks TEXT,models TEXT);CREATE TABLE notes(id INT,guid TEXT,flds TEXT,mid INT);CREATE TABLE cards(id INT,nid INT,did INT,ord INT);");
 const models={10:{flds:['Name','Code','Diagram'].map((name,ord)=>({name,ord})),
  tmpls:[{ord:2,qfmt:'{{#Code}}Code of {{Name}}?{{/Code}}',afmt:'{{FrontSide}}<hr>{{Code}}'},
   {ord:3,qfmt:'{{Diagram}}',afmt:'{{Name}}'}]}};
 sample.run('INSERT INTO col VALUES(?,?)',['{}',JSON.stringify(models)]);
 sample.run('INSERT INTO notes VALUES(1,?,?,10)',['alpha','Alpha\x1fA\x1f<img src="local.gif">']);
 sample.run('INSERT INTO cards VALUES(1,1,1,2),(2,1,1,3)');
 const files={'collection.anki21':sample.export(),media:new TextEncoder().encode('{"0":"local.gif"}')};
 const missing=await parse(zipSync(files));
 assert.equal(missing.reasons['Missing or unsupported image'],1);
 files[0]=Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64');
 const custom=await parse(zipSync(files));
 assert.equal(custom.skipped,0);
 const [question,picture]=custom.decks[0].cards;
 assert.equal(question.front,'Code of Alpha?');assert.equal(question.back,'A');
 assert.equal(picture.frontImage,files[0].toString('base64'));assert.equal(picture.back,'Alpha');
 sample.close();
 const db=new SQL.Database();
 db.run("CREATE TABLE col(decks TEXT); INSERT INTO col VALUES ('{\"1\":{\"name\":\"One\"},\"2\":{\"name\":\"Two\"}}');"+
 "CREATE TABLE notes(id INTEGER PRIMARY KEY,guid TEXT,flds TEXT);CREATE TABLE cards(id INTEGER PRIMARY KEY,nid INT,did INT,ord INT);"+
 "INSERT INTO notes VALUES(1,'n1','<b>Q</b>\x1fA'),(2,'n2','Hello\x1fHi'),(3,'n3','{{c1::Hi}}\x1fX');"+
 "INSERT INTO cards VALUES(1,1,1,0),(2,2,2,1),(3,3,2,0);");
 const legacy=await parse(zipSync({'collection.anki2':db.export()}));
 assert.equal(legacy.skipped,1);assert.equal(legacy.decks.length,2);
 assert.equal(legacy.decks[0].cards[0].front,'Q');assert.equal(legacy.decks[1].cards[0].front,'Hi');
 db.run("CREATE TABLE decks(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO decks VALUES(1,'One'),(2,'Two')");
 const modern=await parse(zipSync({'collection.anki21b':zlib.zstdCompressSync(db.export()),'collection.anki2':new Uint8Array(5)}));
 assert.deepEqual(modern,legacy);db.close();
 await import('../../'+base+'worker.js');
 const site='https://example.org/';
 const dashboard=origin+'options.html#cards';
 assert.equal((await send('feed',{},site)).rows.length,5);
 assert.equal((await send('studyStatus',{},origin+'study.html#import')).decks.length,0);
 await assert.rejects(send('studyStatus',{},site+'#import'));
 for(const deck of legacy.decks)await send('studyImport',{deck,fileName:'sample.apkg'});
 assert.equal((await send('feed',{},site)).rows.length,0,'Import retires starter cards even before enabling placement');
 const status=await send('studyStatus');
 assert.equal((await send('status',{},dashboard)).deckCounts.mixed,false);
 assert.equal(status.decks[0].fileName,'sample.apkg');
 assert.ok(status.decks[0].importedAt>0);
 assert.equal(status.decks[0].seconds,15);
 await assert.rejects(send('studyCard',{},site));
 for(const d of status.decks)d.limit=1;
 await send('studySettings',{...status,placement:true,rotation:'balanced'});
 const paused=await send('studySettings',{...status,enabled:false,placement:true});
 assert.equal(paused.enabled,false);
 assert.equal(paused.placement,true);
 assert.equal(paused.decks[0].enabled,true);
 await assert.rejects(send('studyCard',{},site));
 await assert.rejects(send('studyCard'));
 await send('studySettings',{...paused,enabled:true});
 await assert.rejects(send('studyStatus',{},site));
 const first=await send('studyCard',{},site);
 assert.equal(first.token,(await send('studyCard')).token);
 const {view}=await send('studySkip',first);
 assert.notEqual(view.name,first.name);
 assert.equal((await send('studyStatus')).decks[0].reviews,0);
 const grade={token:view.token,rating:3,elapsed:7};
 await import('../../'+base+'worker.js?restart');
 assert.equal((await send('studyGrade',grade)).view,null,'skipped card stays out of this round after restart');
 assert.equal((await send('studyCard')).name,first.name,'next round includes the skipped card');
 assert.ok((await send('studyGrade',grade)).stale);
 const d=status.decks[1];
 const updated=await send('studyImport',{id:d.id,deck:legacy.decks[1],fileName:'updated.apkg'});
 assert.equal(updated.decks[1].fileName,'updated.apkg');
 assert.equal(updated.decks[0].fileName,'sample.apkg');
 assert.equal(updated.decks[1].reviews,1);
 assert.equal(updated.decks[1].studySeconds,7);
 assert.equal(updated.decks[1].due,0);
 updated.decks[0].enabled=false;
 await send('studySettings',{...updated,rotation:'weighted'});
 assert.equal(await send('studyCard'),null);
 assert.equal((await send('studyDelete',{id:d.id})).decks.length,1);
 const deck={source:'three',name:'Sample',cards:['A','B','C'].map(key=>({key,front:key,back:'answer'}))};
 let state=await send('studyImport',{deck});
 const target=state.decks[1],random=Math.random,clock=Date.now;
 assert.equal(target.cardOrder,'dueShuffle');
 async function order(value){
  target.cardOrder=value;
  await send('studySettings',state);
 }
 try{
  await assert.rejects(order('unknown'));
  await order('sequential');
  const a=await send('studyCard');
  assert.equal(a.front,'A');
  const b=(await send('studySkip',a)).view;
  assert.equal(b.front,'B');
  await import('../../'+base+'worker.js?afterSkip');
  assert.equal((await send('studyCard')).token,b.token);
  assert.equal((await send('studyGrade',{...b,rating:1,elapsed:3})).view.front,'C');
  await order('shuffle');
  Math.random=()=>0;
  const c=await send('studyCard');
  assert.equal(c.front,'C');
  assert.equal((await send('studySkip',c)).view.front,'A','future B excluded');
  const later=clock()+120000;
  Date.now=()=>later;
  await order('sequential');
  assert.equal((await send('studyCard')).front,'A');
  await order('dueShuffle');
  assert.equal((await send('studyCard')).front,'B','overdue B takes precedence');
  await order('shuffle');
  assert.equal((await send('studyCard')).front,'C','shuffle mixes due reviews with new cards');
  await import('../../'+base+'worker.js?afterOrder');
  const result=await send('studyStatus');
  assert.deepEqual(result.decks.map(d=>d.cardOrder),['dueShuffle','shuffle']);
  assert.equal((await send('studyImport',{id:target.id,deck})).decks[1].cardOrder,'shuffle');
  await order('dueShuffle');
  assert.equal((await send('studyCard')).front,'B');
  assert.equal((await send('studySkip',await send('studyCard'))).view.front,'C','new cards shuffled after review');
 }finally{Math.random=random;Date.now=clock}
 const webCard=(token)=>send('studyCard',{inline:true,token},site);
 const config=await send('studyStatus');
 assert.equal(config.mode,'interval');assert.equal(config.every,3);
 await assert.rejects(send('studySettings',{...config,every:1}));
 await assert.rejects(send('studySettings',{...config,mode:'invalid'}));
 await send('studySettings',{...config,placement:true,mode:'only',every:5});
 assert.equal((await send('status',{},dashboard)).deckCounts.mixed,true);
 const feed=await send('feed',{},site);
 assert.equal(feed.study,true);assert.equal(feed.rows.length,0);
 const one=await webCard(),two=await webCard();
 assert.notEqual(one.front,two.front);
 assert.equal((await webCard(one.token)).front,one.front);
 await import('../../'+base+'worker.js?webRestart');
 assert.equal((await webCard(two.token)).token,two.token);
 const before=await send('studyStatus');
 assert.equal(before.mode,'mixed','legacy Study only maps to Mixed');assert.equal(before.every,5);
 assert.equal(before.decks[1].reviews,config.decks[1].reviews);
 const rating={inline:true,token:one.token,rating:3,elapsed:2};
 await send('studyGrade',rating,site);
 assert.equal((await send('studyGrade',rating,site)).stale,true);
 assert.equal((await send('studyStatus')).decks[1].reviews,before.decks[1].reviews+1);
 console.log('PASS website question rotation, restored tokens, independent grades and interval validation');
 console.log('PASS per-deck card order, skips, due priority, future exclusion, persistence and reimport');
 console.log('PASS legacy and compressed Anki, two decks, skip, restart, duplicate grade, reimport, disable and delete');
}
run().catch(error=>{console.error(error);process.exitCode=1});
