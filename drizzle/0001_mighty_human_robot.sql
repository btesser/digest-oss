CREATE TABLE `ai_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`entry_id` text NOT NULL,
	`status` text NOT NULL,
	`result` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`month` text NOT NULL,
	`reserved_cents` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_sessions` (
	`entry_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`conversation` text NOT NULL,
	`review` text NOT NULL,
	`updated_at` text NOT NULL
);
