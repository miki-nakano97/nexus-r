import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import sharp from 'sharp';
const origin='http://127.0.0.1:5173';
const sign=await fetch(origin+'/signin-with-chatgpt?return_to=/stories',{redirect:'manual'});
const cookie=sign.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
const headers={cookie,origin};
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const size of [768,2300]){
 const image=await sharp(randomBytes(size*size*3),{raw:{width:size,height:size,channels:3}}).png().toBuffer();
 assert.ok(image.length>1024*1024&&image.length<20*1024*1024);
 const form=new FormData();form.append('file',new Blob([image],{type:'image/png'}),'portada.png');form.append('purpose','image');
 const r=await fetch(origin+'/api/files',{method:'POST',headers,body:form,signal:AbortSignal.timeout(60000)});
 assert.equal(r.status,200,'Large cover upload: '+await r.clone().text());
 const {url}=await r.json();
 try{
  const read=await fetch(origin+url,{headers});assert.equal(read.status,200);
  const downloaded=Buffer.from(await read.arrayBuffer());assert.equal(hash(downloaded),hash(image));
  const meta=await sharp(downloaded).metadata();assert.equal(meta.width,size);
  console.log('PASS real PNG upload and exact readback: '+(image.length/1024/1024).toFixed(2)+' MiB');
 }finally{assert.equal((await fetch(origin+url,{method:'DELETE',headers})).status,200);}
}
const huge=new FormData();huge.append('file',new Blob([new Uint8Array(22*1024*1024)]),'oversize.png');huge.append('purpose','image');
assert.equal((await fetch(origin+'/api/files',{method:'POST',headers,body:huge})).status,413);console.log('PASS oversized requests still rejected');
