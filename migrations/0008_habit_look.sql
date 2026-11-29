ALTER TABLE `habit` ADD `color` text;--> statement-breakpoint
ALTER TABLE `habit` ADD `icon` text;--> statement-breakpoint
-- Existing habits get distinct colors in list order, per user (the order of COLOR_ORDER).
UPDATE `habit` SET `color` = (
  SELECT CASE (r.n - 1) % 8
    WHEN 0 THEN 'blue' WHEN 1 THEN 'ochre' WHEN 2 THEN 'rose' WHEN 3 THEN 'teal'
    WHEN 4 THEN 'brick' WHEN 5 THEN 'olive' WHEN 6 THEN 'slate' ELSE 'brown' END
  FROM (
    SELECT `id`, row_number() OVER (
      PARTITION BY `user_id` ORDER BY `archived_at` IS NOT NULL, `position`, `created_at`
    ) AS n FROM `habit`
  ) r
  WHERE r.`id` = `habit`.`id`
) WHERE `color` IS NULL;
