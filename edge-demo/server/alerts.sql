CREATE TABLE `intent_cache` (
	`question` text PRIMARY KEY NOT NULL,
	`topic` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `wicket_alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`subscription` text NOT NULL,
	`expires` integer NOT NULL,
	`last` integer NOT NULL,
	FOREIGN KEY (`uid`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `alerts_expiry` ON `wicket_alerts` (`expires`);