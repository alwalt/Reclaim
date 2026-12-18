// Submit only previously verified release artifacts. Never retry a write automatically.
import {createHmac, randomUUID, sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const env = process.env;
const tokenUrl = 'https://oauth2.googleapis.com/token';
const chromeHost = 'https://chromewebstore.googleapis.com';
const amo = 'https://addons.mozilla.org/api/v5/addons/';
const item = 'eoolgeekgeffpoiemipnalpnjmigegbe';

function required(key) {
  if (!env[key]?.trim()) throw Error('Missing ' + key);
  return env[key].trim();
}

function jwt(alg, claims, key) {
  const now = Math.floor(Date.now()/1000);
  const encoded = [{alg,typ:'JWT'}, {...claims,iat:now,exp:now+180}]
    .map(obj => Buffer.from(JSON.stringify(obj)).toString('base64url')).join('.');
  const signature = alg === 'HS256' ? createHmac('sha256',key).update(encoded).digest()
    : sign('RSA-SHA256',Buffer.from(encoded),key);
  return encoded + '.' + signature.toString('base64url');
}

async function request(url, options) {
  const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(90000),...options});
  if (!response.ok) throw Error(new URL(url).pathname + ' returned HTTP ' + response.status +
    '. Check the store dashboard before retrying.');
  return response.json();
}

async function chromeToken() {
  const json = required('CHROME_SERVICE_ACCOUNT_JSON');
  let assertion;
  try {
    const service = JSON.parse(json);
    assertion = jwt('RS256',{iss:service.client_email,aud:tokenUrl,
      scope:'https://www.googleapis.com/auth/chromewebstore'},service.private_key);
  } catch { throw Error('Invalid Chrome service account JSON or private key'); }
  const body = new URLSearchParams({assertion,grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer'});
  const result = await request(tokenUrl,{method:'POST',body});
  if (!result.access_token) throw Error('Missing Google access token');
  return result.access_token;
}

export async function chrome(version, zip, publisher, token, send=request, wait=sleep) {
  if (!/^[a-zA-Z0-9_-]+$/.test(publisher)) throw Error('Invalid publisher ID');
  const path = '/v2/publishers/' + publisher + '/items/' + item;
  const headers = {Authorization:'Bearer '+token};
  const status = () => send(chromeHost+path+':fetchStatus',{headers});
  const current = await status();
  const pending = current.submittedItemRevisionStatus;
  if (pending && !['REJECTED','CANCELLED'].includes(pending.state))
    throw Error('Existing Chrome submission. Check the dashboard before continuing.');
  if (current.publishedItemRevisionStatus?.distributionChannels?.some(c=>c.crxVersion===version))
    throw Error('Chrome already published this version');
  const upload = await send(chromeHost+'/upload'+path+':upload',{
    method:'POST',headers:{...headers,'Content-Type':'application/zip'},body:zip});
  let state = upload.uploadState;
  for (let i=0; i<60 && ['IN_PROGRESS','UPLOAD_IN_PROGRESS'].includes(state); i++) {
    await wait(5000);
    state = (await status()).lastAsyncUploadState;
  }
  if (state !== 'SUCCEEDED' || (upload.crxVersion && upload.crxVersion !== version))
    throw Error('Chrome upload failed or timed out. Check the draft.');
  const result = await send(chromeHost+path+':publish',{method:'POST',headers});
  if (!['PENDING_REVIEW','PUBLISHED','STAGED'].includes(result.state))
    throw Error('Check Chrome for the submission status before retrying.');
  console.log('Chrome '+version+' '+result.state);
}

export async function firefox(version, zip, source, issuer, secret, send=request, wait=sleep) {
  const call = (path,body) => send(amo+path,{
    headers:{Authorization:'JWT '+jwt('HS256',{iss:issuer,jti:randomUUID()},secret)},
    method:body?'POST':'GET',body});
  const form = new FormData();
  form.set('channel','listed');
  form.set('upload',new Blob([zip],{type:'application/zip'}),'Reclaim.zip');
  const {uuid} = await call('upload/',form);
  if (!/^[a-f0-9-]{32,36}$/i.test(uuid)) throw Error('Invalid Mozilla upload ID');
  for (let i=0; i<60; i++) {
    await wait(5000);
    const check = await call('upload/'+uuid+'/?full_check=true');
    if (!check.processed) continue;
    if (!check.valid || check.submitted || check.version!==version || check.channel!=='listed')
      throw Error('Firefox validation failed. Check Mozilla upload '+uuid);
    const submission = new FormData();
    submission.set('upload',uuid);
    submission.set('source',new Blob([source],{type:'application/zip'}),'Reclaim-source.zip');
    const result = await call('addon/reclaim-cards/versions/',submission);
    if (result.version!==version) throw Error('Check the submitted version in Mozilla Developer Hub');
    console.log('Firefox '+version+' submitted with source');
    return;
  }
  throw Error('Firefox validation timed out');
}

async function main() {
  if (env.DRY_RUN !== 'false' || env.GITHUB_ACTIONS !== 'true') throw Error('Live Actions run required');
  const version = required('RELEASE_TAG').slice(1);
  const file = name => readFileSync(required('RUNNER_TEMP')+'/store/Reclaim-'+name+'.zip');
  if (env.STORE==='chrome') {
    await chrome(version,file('Chrome-'+version),required('CHROME_PUBLISHER_ID'),await chromeToken());
  } else if (env.STORE==='firefox') {
    await firefox(version,file('Firefox-'+version),file('Firefox-'+version+'-source'),
      required('AMO_ISSUER'),required('AMO_SECRET'));
  } else throw Error('Unknown store');
}

if (import.meta.url===pathToFileURL(process.argv[1]).href) await main();
