import { getChatGPTUser } from '../chatgpt-auth';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function authorize(req: Request) {
  const user = await getChatGPTUser();
  if (!user) throw new HttpError(401, 'Inicia sesión para acceder a tu archivo.');
  if (!['GET', 'HEAD'].includes(req.method)) {
    const origin = req.headers.get('origin');
    if (!origin || origin !== new URL(req.url).origin)
      throw new HttpError(403, 'Origen no permitido.');
  }
  return user.userId;
}

/** Bound the body while reading, including requests without Content-Length. */
export async function readBody(req: Request, limit: number) {
  const size = Number(req.headers.get('content-length') || 0);
  if (size > limit) throw new HttpError(413, 'La solicitud supera el tamaño permitido.');
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw new HttpError(413, 'La solicitud supera el tamaño permitido.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export async function readJson(req: Request, limit = 200_000): Promise<unknown> {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    throw new HttpError(415, 'Envía los datos en formato JSON.');
  const bytes = await readBody(req, limit);
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new HttpError(400, 'Los datos enviados no son un JSON válido.'); }
}

export function failure(error: unknown) {
  const known = error instanceof HttpError;
  return Response.json({
    error: known ? error.message : 'No se pudo completar la operación. Inténtalo de nuevo.',
  }, { status: known ? error.status : 500, headers: { 'Cache-Control': 'no-store' } });
}

