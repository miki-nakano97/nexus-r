import { sqliteTable, text, primaryKey } from 'drizzle-orm/sqlite-core';
export const records = sqliteTable('records', {
id:text('id').notNull(),user:text('user').notNull(),kind:text('kind').notNull(),data:text('data').notNull(),updated:text('updated').notNull(),
},t=>[primaryKey({columns:[t.user,t.id]})]);
export const steamConnections = sqliteTable('steam_connections', {
 user:text('user').primaryKey(), steamId:text('steam_id').notNull(),
 encryptedKey:text('encrypted_key').notNull(), lastSync:text('last_sync'),
 lastAttempt:text('last_attempt'),
});
