ALTER TABLE `profiles` ADD `signup_source` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `referred_by_profile_id` text;--> statement-breakpoint
ALTER TABLE `profiles` ADD `referral_rewarded_at` integer;--> statement-breakpoint
ALTER TABLE `profiles` ADD `founding_number` integer;--> statement-breakpoint
CREATE INDEX `profiles_referred_by_idx` ON `profiles` (`referred_by_profile_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_founding_number_idx` ON `profiles` (`founding_number`);