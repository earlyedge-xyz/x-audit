CREATE TABLE `account_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`handle` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`source` text NOT NULL,
	`data_json` text NOT NULL,
	`metrics_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `account_snapshots_handle_fetched_idx` ON `account_snapshots` (`handle`,`fetched_at`);--> statement-breakpoint
CREATE TABLE `apify_usage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`month` text NOT NULL,
	`purpose` text NOT NULL,
	`rows` integer NOT NULL,
	`cost_usd` real NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `apify_usage_month_purpose_idx` ON `apify_usage` (`month`,`purpose`);--> statement-breakpoint
CREATE TABLE `tracked_accounts` (
	`handle` text PRIMARY KEY NOT NULL,
	`display_name` text,
	`chain` text NOT NULL,
	`category` text NOT NULL,
	`curated` integer NOT NULL,
	`active` integer NOT NULL,
	`added_at` integer NOT NULL,
	`source` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `audits` ADD `status` text DEFAULT 'complete' NOT NULL;--> statement-breakpoint
ALTER TABLE `audits` ADD `stage_error` text;--> statement-breakpoint
ALTER TABLE `audits` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `audits` ADD `pipeline` text DEFAULT 'v1' NOT NULL;