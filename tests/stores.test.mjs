import test from 'node:test';
import assert from 'node:assert/strict';
import {chrome,firefox} from '../tools/submit_store.mjs';

const wait = async()=>{};
const version = '1.4.3';
const zip = Buffer.from('example');
const uuid = '12345678-1234-1234-1234-123456789abc';

test('Chrome waits for an asynchronous upload before submission',async()=>{
  const calls=[];
  const replies=[{}, {uploadState:'IN_PROGRESS'}, {lastAsyncUploadState:'SUCCEEDED'}, {state:'PENDING_REVIEW'}];
  await chrome(version,zip,'publisher','token',async(url,opts)=>{
    calls.push(url.split(':').pop());
    if (url.endsWith(':upload')) assert.equal(opts.body,zip);
    return replies.shift();
  },wait);
  assert.deepEqual(calls,['fetchStatus','upload','fetchStatus','publish']);
});

test('Chrome stops on pending review, duplicate, failed or mismatched upload',async()=>{
  for (const replies of [[{submittedItemRevisionStatus:{state:'PENDING_REVIEW'}}],
    [{publishedItemRevisionStatus:{distributionChannels:[{crxVersion:version}]}}],
    [{},{uploadState:'FAILED'}],[{},{uploadState:'SUCCEEDED',crxVersion:'1.4.2'}]]) {
    const calls=[];
    await assert.rejects(chrome(version,zip,'publisher','token',async url=>{
      calls.push(url);return replies.shift();
    },wait),/Existing|already|failed/);
    assert.ok(!calls.some(url=>url.endsWith(':publish')));
  }
});

test('Firefox validates a listed upload and attaches reviewer source',async()=>{
  const calls=[];
  const replies=[{uuid},{processed:false},{processed:true,valid:true,version,channel:'listed'},{version}];
  await firefox(version,zip,'source','issuer','secret',async(url,opts)=>{
    calls.push([url,opts.body]);return replies.shift();
  },wait);
  assert.equal(calls[0][1].get('channel'),'listed');
  assert.match(calls[3][0],/addon\/reclaim-cards\/versions\/$/);
  assert.equal(calls[3][1].get('upload'),uuid);
  assert.equal(await calls[3][1].get('source').text(),'source');
});

test('Firefox never submits an invalid upload',async()=>{
  let count=0;
  await assert.rejects(firefox(version,zip,'source','issuer','secret',async()=>{
    return ++count===1?{uuid}:{processed:true,valid:false};
  },wait),/validation failed/);
  assert.equal(count,2);
});
