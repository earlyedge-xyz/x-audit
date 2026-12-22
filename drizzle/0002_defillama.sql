CREATE TABLE `defillama_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`twitter` text,
	`url` text,
	`parent_id` text,
	`llama_category` text,
	`category` text,
	`chain` text NOT NULL,
	`tvl` real NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `defillama_projects_twitter_idx` ON `defillama_projects` (`twitter`);