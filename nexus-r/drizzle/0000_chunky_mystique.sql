CREATE TABLE `records` (
	`id` text NOT NULL,
	`user` text NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`user`, `id`)
);
