import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5173';
const id='audit-'+crypto.randomUUID();
const ids=[],uploads=[];
let cookie='',passed=0;
const check=(condition,message)=>{assert.ok(condition,message);passed++;console.log('PASS '+message);};
async function call(path,method='GET',body,extra={}) {
 return fetch(origin+path,{method,headers:{cookie,...(method==='GET'||method==='HEAD'?{}:{origin,...(body instanceof FormData?{}:{'content-type':'application/json'})}),...extra},body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
}
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=','base64'));
const pdf=new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
try {
 check((await fetch(origin+'/api/entries')).status===401,'sin sesión no se pueden consultar fichas');
 check((await fetch(origin+'/api/entries',{headers:{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'forged@example.com'}})).status===401,'el servidor local descarta cabeceras de identidad falsificadas');
 const sign=await fetch(origin+'/signin-with-chatgpt?return_to=/',{redirect:'manual'});
 cookie=(sign.headers.getSetCookie?.()||[sign.headers.get('set-cookie')]).filter(Boolean).map(c=>c.split(';')[0]).join('; ');
 check(!!cookie,'inicio de sesión local');
 const baseline=await (await call('/api/entries')).json();
 check(Array.isArray(baseline.entries),'consulta real de D1');
 check((await call('/api/health')).status===200,'salud de aplicación y esquema');
 const anime={id:id+'-anime',kind:'anime',title:'Prueba temporal 日本語',status:'En curso',seasons:[{name:'Temporada 1',watched:5,total:12,status:'En curso'},{name:'Temporada 2',watched:0,total:24,status:'Pendiente'}]};
 ids.push(anime.id);
 check((await call('/api/entries','POST',anime)).status===200,'guardar anime con dos temporadas');
 check((await call('/api/entries','POST',{...anime,title:'Prueba editada',rating:8})).status===200,'editar anime');
 const reload=await (await call('/api/entries')).json();
 check(reload.entries.filter(e=>e.id===anime.id).length===1&&reload.entries.find(e=>e.id===anime.id).seasons.length===2,'persistencia y ausencia de duplicados al recargar');
 for(const [bytes,name,purpose] of [[png,'test.png','image'],[pdf,'test.pdf','pdf']]){
  const form=new FormData();form.append('file',new File([bytes],name));form.append('purpose',purpose);
  const response=await call('/api/files','POST',form);
  check(response.status===200,'subida real R2 '+name);
  const data=await response.json();uploads.push(data.url);
  const download=await call(data.url);
  check(download.status===200&&Buffer.from(await download.arrayBuffer()).equals(Buffer.from(bytes)),'descarga sin alterar bytes '+name);
 }
 const story={id:id+'-story',kind:'story',title:'Historia de prueba temporal',cover:uploads[0],pdf:uploads[1],characters:[{name:'Personaje',description:'Descripción editable',image:uploads[0]}]};
 ids.push(story.id);
 check((await call('/api/entries','POST',story)).status===200,'guardar historia con PDF, portada y personaje');
 check((await call(uploads[1],'DELETE')).status===409,'protección de adjuntos en uso');
 const range=await call(uploads[1],'GET',undefined,{range:'bytes=0-4'});
 check(range.status===206&&await range.text()==='%PDF-','lectura parcial PDF real');
 check((await call(uploads[1],'HEAD')).headers.get('content-length')===String(pdf.length),'metadatos HEAD del PDF');
 check((await call('/api/entries','POST',anime,{origin:'https://example.com'})).status===403,'bloqueo CSRF real');
 check((await call('/api/entries','POST',{...anime,cover:uploads[1]})).status===400,'rechazo de PDF usado como portada');
 check((await call('/api/steam','POST',{key:'invalid',steamId:'76561199213316247'})).status===400,'validación de credenciales Steam sin petición externa');
 const signout=await fetch(origin+'/signout-with-chatgpt?return_to=/',{headers:{cookie},redirect:'manual'});
 check(signout.status>=300&&signout.status<400,'cierre de sesión local');
} finally {
 for(const entryId of ids){const r=await call('/api/entries?id='+encodeURIComponent(entryId),'DELETE');assert.equal(r.status,200);}
 for(const url of uploads){const r=await call(url,'DELETE');assert.equal(r.status,200);}
 const final=await (await call('/api/entries')).json();
 assert.ok(!final.entries.some(e=>e.id.startsWith(id)));
 console.log('Limpieza verificada: no quedan fichas ni adjuntos de estas pruebas.');
}
console.log(passed+' comprobaciones HTTP reales superadas.');

