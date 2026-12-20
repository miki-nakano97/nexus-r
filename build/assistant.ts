import type { IncomingMessage, ServerResponse } from 'node:http';
import { questions, isIntent } from '../app/lib/intents';

// The only input to Ollama is the question. No tools, history or archive data.
export async function classify(question: string, signal: AbortSignal, send = fetch) {
  const result = await send('http://127.0.0.1:11434/api/generate', {
    method: 'POST', redirect: 'error', signal,
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({
      model: 'gemma3:4b', stream: false, keep_alive: '2m',
      system: 'Clasifica la consulta según estos ejemplos. Para juegos: logros pendientes, pocos logros restantes, completar o platinar corresponden a close. Usa games solo para clasificar por horas totales. Usa week para horas de los últimos siete días. Si pide otro periodo, otro dato o no encaja usa unknown. Devuelve únicamente la categoría en JSON. '+JSON.stringify(questions),
      prompt: question,
      format: {type:'object',properties:{intent:{type:'string',enum:Object.keys(questions)}},required:['intent']},
      options: {temperature:0,num_predict:40,num_ctx:1024,num_thread:4,num_gpu:0},
    }),
  });
  if (!result.ok) throw Error('offline');
  const data=await result.json();
  if(!data||typeof data!=='object'||!('response' in data)||typeof data.response!=='string') throw Error('invalid');
  const {intent}=JSON.parse(data.response);
  if (!isIntent(intent)) throw Error('invalid');
  return intent;
}

let active = false;
export async function assistant(request: IncomingMessage, response: ServerResponse) {
  const reply = (code:number, data:object) => {
    if (response.destroyed) return;
    response.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    response.end(JSON.stringify(data));
  };
  if (active) return reply(429,{error:'busy'});
  let question:unknown;
  try {
    let size=0;
    const chunks:Buffer[]=[];
    for await (const chunk of request) {
      size+=chunk.length;
      if(size>2048) return reply(413,{error:'size'});
      chunks.push(chunk);
    }
    question=JSON.parse(Buffer.concat(chunks).toString('utf8')).question;
  } catch { return reply(400,{error:'json'}); }
  if(typeof question!=='string'||!question.trim()||question.length>300)return reply(400,{error:'question'});
  if(active)return reply(429,{error:'busy'});
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  response.once('close',()=>controller.abort());
  active=true;
  try { reply(200,{intent:await classify(question.trim(),controller.signal)}); }
  catch { reply(503,{error:'offline'}); }
  finally { clearTimeout(timer);active=false; }
}
