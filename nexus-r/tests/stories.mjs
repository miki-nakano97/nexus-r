import assert from 'node:assert/strict';
import {createCanvas,DOMMatrix,ImageData,Path2D} from '@napi-rs/canvas';
Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});
const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
export function fixture(text=true){
 const stream=text?'BT /F1 18 Tf 30 150 Td (NEXUS-R story reader) Tj ET':'';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
 let output='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(output.length);output+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=output.length;output+=`xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return new TextEncoder().encode(output);
}
const task=pdfjs.getDocument({data:fixture(),isEvalSupported:false,useSystemFonts:true});const doc=await task.promise;assert.equal(doc.numPages,1);const page=await doc.getPage(1),text=await page.getTextContent();assert.ok(text.items.some(x=>x.str==='NEXUS-R story reader'));console.log('PASS PDF text extraction preserves manuscript text');
const viewport=page.getViewport({scale:1}),canvas=createCanvas(viewport.width,viewport.height);await page.render({canvas,viewport}).promise;const pixels=canvas.getContext('2d').getImageData(0,0,300,200).data;assert.ok(pixels.some((n,i)=>i%4!==3&&n<100));console.log('PASS PDF original page renders visible text');await task.destroy();
const blank=pdfjs.getDocument({data:fixture(false),isEvalSupported:false});const empty=await blank.promise;assert.equal((await(await empty.getPage(1)).getTextContent()).items.length,0);console.log('PASS image-only or empty pages do not invent extracted text');await blank.destroy();
const corrupt=pdfjs.getDocument({data:new TextEncoder().encode('%PDF-1.4\nbroken\n%%EOF'),isEvalSupported:false});await assert.rejects(corrupt.promise);await corrupt.destroy();console.log('PASS malformed PDF is rejected by the reader');
{const {readFile}=await import('node:fs/promises');const served=await readFile('public/pdfjs/pdf.worker.min.mjs'),bundled=await readFile('node_modules/pdfjs-dist/build/pdf.worker.min.mjs');assert.ok(served.equals(bundled),'public/pdfjs/pdf.worker.min.mjs debe coincidir con la versión instalada de pdfjs-dist');console.log('PASS PDF worker served from public matches the installed pdfjs-dist');}
