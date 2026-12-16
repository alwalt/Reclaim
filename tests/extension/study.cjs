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
 const ctx=vm.createContext({TextDecoder,TextEncoder,Uint8Array,ArrayBuffer,console,initSqlJs:async()=>SQL});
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
 for(const deck of legacy.decks)await send('studyImport',{deck});
 const status=await send('studyStatus');
 assert.equal(status.decks[0].seconds,15);
 await assert.rejects(send('studyCard',{},site));
 for(const d of status.decks)d.limit=1;
 await send('studySettings',{...status,placement:true,rotation:'balanced'});
 await assert.rejects(send('studyStatus',{},site));
 const first=await send('studyCard',{},site);
 assert.equal(first.token,(await send('studyCard')).token);
 const {view}=await send('studySkip',first);
 assert.notEqual(view.name,first.name);
 assert.equal((await send('studyStatus')).decks[0].reviews,0);
 const grade={token:view.token,rating:3,elapsed:7};
 await import('../../'+base+'worker.js?restart');
 assert.equal((await send('studyGrade',grade)).view.name,first.name);
 assert.ok((await send('studyGrade',grade)).stale);
 const d=status.decks[1];
 const updated=await send('studyImport',{id:d.id,deck:legacy.decks[1]});
 assert.equal(updated.decks[1].reviews,1);
 assert.equal(updated.decks[1].studySeconds,7);
 assert.equal(updated.decks[1].due,0);
 updated.decks[0].enabled=false;
 await send('studySettings',{...updated,rotation:'weighted'});
 assert.equal(await send('studyCard'),null);
 assert.equal((await send('studyDelete',{id:d.id})).decks.length,1);
 console.log('PASS legacy and compressed Anki, two decks, skip, restart, duplicate grade, reimport, disable and delete');
}
run().catch(error=>{console.error(error);process.exitCode=1});
