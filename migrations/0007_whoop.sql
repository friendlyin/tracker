CREATE TABLE `whoop_connection` (
	`user_id` text PRIMARY KEY NOT NULL,
	`whoop_user_id` text,
	`access_token` text NOT NULL,
	`refresh_token` text NOT NULL,
	`expires_at` integer NOT NULL,
	`scope` text NOT NULL,
	`last_sync_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `whoop_cycle` (
	`user_id` text NOT NULL,
	`id` integer NOT NULL,
	`start` integer NOT NULL,
	`end` integer,
	`local_date` text NOT NULL,
	`strain` real,
	`raw` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`)
);
--> statement-breakpoint
CREATE INDEX `whoop_cycle_user_date_idx` ON `whoop_cycle` (`user_id`,`local_date`);--> statement-breakpoint
CREATE TABLE `whoop_recovery` (
	`user_id` text NOT NULL,
	`cycle_id` integer NOT NULL,
	`sleep_id` text,
	`local_date` text NOT NULL,
	`score_state` text NOT NULL,
	`recovery` real,
	`resting_hr` real,
	`hrv_ms` real,
	`raw` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `cycle_id`)
);
--> statement-breakpoint
CREATE INDEX `whoop_recovery_user_date_idx` ON `whoop_recovery` (`user_id`,`local_date`);--> statement-breakpoint
CREATE TABLE `whoop_sleep` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`cycle_id` integer,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`local_date` text NOT NULL,
	`nap` integer NOT NULL,
	`score_state` text NOT NULL,
	`performance` real,
	`efficiency` real,
	`sleep_min` real,
	`raw` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `whoop_sleep_user_date_idx` ON `whoop_sleep` (`user_id`,`local_date`);--> statement-breakpoint
CREATE TABLE `whoop_workout` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`local_date` text NOT NULL,
	`sport` text,
	`strain` real,
	`avg_hr` real,
	`max_hr` real,
	`raw` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `whoop_workout_user_date_idx` ON `whoop_workout` (`user_id`,`local_date`);