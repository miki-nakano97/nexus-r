import { env } from 'cloudflare:workers';
export async function GET() {
  try {
    await env.DB!.prepare('SELECT id FROM records LIMIT 0').all();
    return Response.json({application:'NEXUS-R',ready:true},{headers:{'Cache-Control':'no-store'}});
  } catch {
    return Response.json({application:'NEXUS-R',ready:false},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
