CREATE TABLE `hazards` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `officers` (
	`email` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`added_by` text NOT NULL
);
