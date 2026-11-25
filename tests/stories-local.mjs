import assert from 'node:assert/strict';
import {fixture} from '../tests/stories.mjs';
import {createCanvas} from '@napi-rs/canvas';
const o='http://127.0.0.1:5173';const sign=await fetch(o+'/signin-with-chatgpt?return_to=/stories',{redirect:'manual'});const cookie=sign.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');const headers={cookie,origin:o};
const id='story-test-'+crypto.randomUUID(),assets=[];let saved=false;
try{
 const page=await fetch(o+'/stories',{headers});assert.equal(page.status,200);assert.ok((await page.text()).includes('Historias'));console.log('PASS stories route serves authenticated application');
 for(const [data,type,purpose] of [[fixture(),'application/pdf','pdf'],[createCanvas(10,10).toBuffer('image/png'),'image/png','image']]){const f=new FormData();f.append('file',new Blob([data],{type}),'fixture');f.append('purpose',purpose);const r=await fetch(o+'/api/files',{method:'POST',headers,body:f});assert.equal(r.status,200);assets.push((await r.json()).url);}
 const body={id,kind:'story',title:'STORY INTEGRATION TEST',synopsis:'Sinopsis de prueba',status:'En curso',pdf:assets[0],cover:assets[1],characters:[{name:'Personaje de prueba',description:'Descripción guardada',image:'',transformations:[{name:'Forma de prueba',description:'Apariencia alternativa',image:assets[1],abilities:'Habilidad guardada',trigger:'Condición guardada'}]}]};
 let r=await fetch(o+'/api/entries',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200);saved=true;
 const all=await(await fetch(o+'/api/entries',{headers})).json();const stored=all.entries.find(x=>x.id===id);assert.equal(stored.characters[0].description,body.characters[0].description);assert.equal(stored.pdf,assets[0]);assert.equal(stored.characters.length,1);assert.equal(stored.characters[0].transformations[0].abilities,'Habilidad guardada');console.log('PASS PDF cover synopsis and character persist after reload');
 r=await fetch(o+assets[0],{headers:{...headers,Range:'bytes=0-7'}});assert.equal(r.status,206);assert.equal(await r.text(),'%PDF-1.4');console.log('PASS reader receives authenticated PDF byte ranges');
 r=await fetch(o+assets[1],{method:'DELETE',headers});assert.equal(r.status,409);console.log('PASS referenced character image cannot be deleted');
 r=await fetch(o+'/pdfjs/standard_fonts/FoxitSerif.pfb');assert.equal(r.status,200);console.log('PASS PDF standard font assets served locally');
}finally{
 if(saved){const r=await fetch(o+'/api/entries?id='+id,{method:'DELETE',headers});assert.equal(r.status,200);}
 for(const url of assets){const r=await fetch(o+url,{method:'DELETE',headers});assert.equal(r.status,200);}
 console.log('PASS temporary story and uploaded test files cleaned up');
}
