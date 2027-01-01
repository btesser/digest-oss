CREATE TABLE `foods` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`identity_key` text NOT NULL,
	`value` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `foods_user` ON `foods` (`user_id`);--> statement-breakpoint
CREATE INDEX `foods_identity` ON `foods` (`user_id`,`identity_key`);