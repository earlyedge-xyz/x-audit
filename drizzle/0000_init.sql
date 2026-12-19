CREATE TABLE `audit_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`audit_id` text,
	`target_handle` text NOT NULL,
	`competitor_handle` text NOT NULL,
	`overall_score` integer,
	`cached` integer NOT NULL,
	`status` text NOT NULL,
	`error_code` text,
	`ip_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_requests_ip_created_idx` ON `audit_requests` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_requests_created_idx` ON `audit_requests` (`created_at`);--> statement-breakpoint
CREATE TABLE `audits` (
	`id` text PRIMARY KEY NOT NULL,
	`target_handle` text NOT NULL,
	`competitor_handle` text NOT NULL,
	`overall_score` integer NOT NULL,
	`grade` text NOT NULL,
	`metrics_mode` text NOT NULL,
	`provider` text NOT NULL,
	`report_json` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audits_pair_created_idx` ON `audits` (`target_handle`,`competitor_handle`,`created_at`);
