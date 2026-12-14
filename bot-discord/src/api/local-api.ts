// API local de solo lectura para NEXUS: `GET http://127.0.0.1:<puerto>/v1/resumen`.
//
//  - Solo escucha en 127.0.0.1: nada de fuera de este equipo llega aquí.
//  - Rechaza cualquier cabecera `Host` que no sea local (una web maliciosa no puede llegar
//    con un nombre de dominio que apunte a 127.0.0.1).
//  - No da permisos CORS: una página abierta en el navegador no puede leer la respuesta.
//    NEXUS la pide desde su propio servidor.
//  - Solo GET. No hay ninguna ruta que cambie nada.
//
// Si el puerto está ocupado, el bot sigue funcionando sin la API y lo apunta en el registro.

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describeError, type Logger } from '../logger.ts';

export const DEFAULT_LOCAL_API_PORT = 47914;

export type LocalApi = { port: number; close(): Promise<void> };

export function startLocalApi(options: { port: number; summary: () => unknown; logger: Logger }): Promise<LocalApi | null> {
  const { logger, summary } = options;
  return new Promise((resolve) => {
    const server = createServer((request, response) => {
      const send = (status: number, body: unknown) => {
        const text = JSON.stringify(body);
        response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(text) });
        response.end(request.method === 'HEAD' ? undefined : text);
      };
      const port = (server.address() as AddressInfo).port;
      const host = (request.headers.host ?? '').toLowerCase();
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(403, { error: 'Solo se atiende desde este equipo.' });
      if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, { error: 'Solo lectura.' });
      const path = (request.url ?? '').split('?')[0];
      if (path !== '/v1/resumen') return send(404, { error: 'No existe.' });
      try {
        send(200, summary());
      } catch (error) {
        logger.warn('La API local no pudo preparar el resumen', describeError(error));
        send(500, { error: 'No se pudo preparar el resumen.' });
      }
    });
    server.once('error', (error) => {
      logger.warn('No se pudo abrir la API local para NEXUS: el bot sigue sin ella', { puerto: options.port, ...describeError(error), stack: undefined });
      resolve(null);
    });
    server.listen(options.port, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port;
      // Que la API esté abierta no debe impedir que el proceso termine.
      server.unref();
      resolve({
        port,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    });
  });
}
