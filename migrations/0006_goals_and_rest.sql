ALTER TABLE `exercise` ADD `rest_sec` integer;--> statement-breakpoint
ALTER TABLE `exercise` ADD `unilateral` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `habit` ADD `period` text DEFAULT 'day' NOT NULL;--> statement-breakpoint
ALTER TABLE `habit` ADD `week_measure` text;--> statement-breakpoint
ALTER TABLE `habit` ADD `week_target` real;--> statement-breakpoint
ALTER TABLE `workout_set` ADD `rest_sec` integer;--> statement-breakpoint
-- Rest after each library exercise (generic defaults, see shared/workouts/rest.ts SEED_REST).
UPDATE `exercise` SET `rest_sec` = CASE `seed_key`
  WHEN 'bench_press' THEN 180
  WHEN 'back_squat' THEN 180
  WHEN 'front_squat' THEN 180
  WHEN 'deadlift' THEN 180
  WHEN 'overhead_press' THEN 180
  WHEN 'barbell_row' THEN 180
  WHEN 'romanian_deadlift' THEN 180
  WHEN 'close_grip_bench' THEN 180
  WHEN 'incline_db_press' THEN 120
  WHEN 'db_bench_press' THEN 120
  WHEN 'chest_press_machine' THEN 120
  WHEN 'dip' THEN 120
  WHEN 'pull_up' THEN 120
  WHEN 'lat_pulldown' THEN 120
  WHEN 'cable_row' THEN 120
  WHEN 'db_shoulder_press' THEN 120
  WHEN 'leg_press' THEN 120
  WHEN 'hip_thrust' THEN 120
  WHEN 'bulgarian_split_squat' THEN 90
  WHEN 'db_row' THEN 90
  WHEN 'cable_fly' THEN 90
  WHEN 'leg_extension' THEN 90
  WHEN 'leg_curl' THEN 90
  WHEN 'barbell_curl' THEN 90
  WHEN 'db_curl' THEN 90
  WHEN 'hammer_curl' THEN 90
  WHEN 'cable_curl' THEN 90
  WHEN 'triceps_pushdown' THEN 90
  WHEN 'overhead_triceps_ext' THEN 90
  WHEN 'skull_crusher' THEN 90
  WHEN 'push_up' THEN 90
  WHEN 'lateral_raise' THEN 60
  WHEN 'rear_delt_fly' THEN 60
  WHEN 'face_pull' THEN 60
  WHEN 'hanging_leg_raise' THEN 60
  WHEN 'cable_crunch' THEN 60
  WHEN 'ab_wheel' THEN 60
  WHEN 'calf_press_leg_press' THEN 60
  WHEN 'standing_calf_raise' THEN 60
  WHEN 'seated_calf_raise' THEN 60
  END
WHERE `seed_key` IS NOT NULL AND `rest_sec` IS NULL;--> statement-breakpoint
UPDATE `exercise` SET `unilateral` = 1 WHERE `seed_key` IN ('bulgarian_split_squat', 'db_row');--> statement-breakpoint
-- Backfill the weekly deep focus goal rollups for sessions logged before they existed: deep sessions
-- of at least 15 minutes, and their minutes past the first 15 (shared/focus/goal.ts).
INSERT OR REPLACE INTO `metric_daily` (`user_id`, `metric`, `local_date`, `dimension`, `value`)
SELECT `user_id`, 'focus.goal_sessions', `local_date`, '', count(*)
FROM (
  SELECT `user_id`, `local_date`, coalesce(`value`, (`ended_at` - `occurred_at`) / 60000.0) AS `len`
  FROM `entry`
  WHERE `tracker` = 'focus' AND json_extract(`data`, '$.kind') = 'deep'
    AND (`value` IS NOT NULL OR `ended_at` IS NOT NULL)
)
WHERE `len` >= 15
GROUP BY `user_id`, `local_date`;--> statement-breakpoint
INSERT OR REPLACE INTO `metric_daily` (`user_id`, `metric`, `local_date`, `dimension`, `value`)
SELECT `user_id`, 'focus.goal_min', `local_date`, '', sum(round(`len` - 15))
FROM (
  SELECT `user_id`, `local_date`, coalesce(`value`, (`ended_at` - `occurred_at`) / 60000.0) AS `len`
  FROM `entry`
  WHERE `tracker` = 'focus' AND json_extract(`data`, '$.kind') = 'deep'
    AND (`value` IS NOT NULL OR `ended_at` IS NOT NULL)
)
WHERE `len` >= 15
GROUP BY `user_id`, `local_date`;
