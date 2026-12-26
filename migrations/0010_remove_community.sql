-- Removes the community feed: posts, their photos, hearts and comments, and the notifications they produced.
-- Hand-ordered (not the generated order): the reports table is rebuilt first so nothing references `posts` or
-- `post_comments` when they are dropped. D1 ignores `PRAGMA foreign_keys`, so constraints are deferred instead.
PRAGMA defer_foreign_keys = true;--> statement-breakpoint
-- Reports about a post or a comment have nothing left to point at; profile and review reports are kept.
DELETE FROM `reports` WHERE `post_id` IS NOT NULL OR `comment_id` IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`review_id` text,
	`reason` text NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`reporter_email` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`resolved_by` text,
	`resolved_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_reports`("id", "profile_id", "review_id", "reason", "details", "reporter_email", "status", "resolved_by", "resolved_at", "created_at") SELECT "id", "profile_id", "review_id", "reason", "details", "reporter_email", "status", "resolved_by", "resolved_at", "created_at" FROM `reports`;--> statement-breakpoint
DROP TABLE `reports`;--> statement-breakpoint
ALTER TABLE `__new_reports` RENAME TO `reports`;--> statement-breakpoint
CREATE INDEX `reports_status_idx` ON `reports` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `reports_profile_idx` ON `reports` (`profile_id`);--> statement-breakpoint
CREATE INDEX `reports_review_idx` ON `reports` (`review_id`);--> statement-breakpoint
DROP TABLE `notifications`;--> statement-breakpoint
DROP TABLE `post_comments`;--> statement-breakpoint
DROP TABLE `post_hearts`;--> statement-breakpoint
DROP TABLE `post_photos`;--> statement-breakpoint
DROP TABLE `posts`;--> statement-breakpoint
-- Daily post and comment counters are no longer read.
DELETE FROM `usage_counters` WHERE `kind` IN ('post', 'comment');
