CREATE TABLE `steam_connections` (
	`user` text PRIMARY KEY NOT NULL,
	`steam_id` text NOT NULL,
	`encrypted_key` text NOT NULL,
	`last_sync` text,
	`last_attempt` text
);
