ALTER TABLE `profiles` ADD `license_type` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `license_number` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `license_verified_at` integer;--> statement-breakpoint
ALTER TABLE `profiles` ADD `email_updates` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `nudge_sent_at` integer;--> statement-breakpoint
ALTER TABLE `profiles` ADD `last_digest_period` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `quotations` ADD `view_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `quotations` ADD `first_viewed_at` integer;--> statement-breakpoint
ALTER TABLE `quotations` ADD `last_viewed_at` integer;--> statement-breakpoint
ALTER TABLE `quotations` ADD `accepted_at` integer;--> statement-breakpoint
ALTER TABLE `quotations` ADD `accepted_name` text DEFAULT '' NOT NULL;