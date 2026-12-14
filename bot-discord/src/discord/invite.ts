// Enlace para añadir el bot a un servidor.
//
// Pide lo justo: ver canales, enviar mensajes e insertar enlaces (los embeds). Los comandos
// slash y los botones no necesitan nada más, y el bot no lee los mensajes del servidor.
// `integration_type=0` fuerza la instalación en un servidor: el bot no tiene sentido como
// aplicación personal, porque todo lo que hace pertenece a un servidor.

import { PermissionFlagsBits } from 'discord.js';

export const INVITE_PERMISSIONS = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.EmbedLinks;

export function inviteUrl(clientId: string): string {
  const params = new URLSearchParams({ client_id: clientId, scope: 'bot applications.commands', permissions: INVITE_PERMISSIONS.toString(), integration_type: '0' });
  return `https://discord.com/oauth2/authorize?${params}`;
}
