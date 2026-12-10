CREATE INDEX `notifications_unread_idx` ON `notifications` (`user_id`) WHERE "notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE INDEX `notifications_post_idx` ON `notifications` (`post_id`);--> statement-breakpoint
CREATE INDEX `notifications_actor_idx` ON `notifications` (`actor_profile_id`);--> statement-breakpoint
CREATE INDEX `post_comments_profile_idx` ON `post_comments` (`profile_id`);--> statement-breakpoint
CREATE INDEX `post_photos_profile_idx` ON `post_photos` (`profile_id`);--> statement-breakpoint
CREATE INDEX `posts_project_idx` ON `posts` (`project_id`);--> statement-breakpoint
CREATE INDEX `project_updates_profile_idx` ON `project_updates` (`profile_id`);--> statement-breakpoint
CREATE INDEX `project_updates_photo_idx` ON `project_updates` (`photo_id`);--> statement-breakpoint
CREATE INDEX `reports_profile_idx` ON `reports` (`profile_id`);--> statement-breakpoint
CREATE INDEX `reports_post_idx` ON `reports` (`post_id`);--> statement-breakpoint
CREATE INDEX `reports_comment_idx` ON `reports` (`comment_id`);--> statement-breakpoint
CREATE INDEX `reports_review_idx` ON `reports` (`review_id`);