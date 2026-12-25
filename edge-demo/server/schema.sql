CREATE TABLE `balls` (
	`seq` integer PRIMARY KEY NOT NULL,
	`slot` integer NOT NULL,
	FOREIGN KEY (`slot`) REFERENCES `deliveries`(`slot`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `clock` (
	`id` text PRIMARY KEY NOT NULL,
	`epoch` integer NOT NULL,
	`written` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `deliveries` (
	`slot` integer PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`ai` text,
	`claimed` integer
);
--> statement-breakpoint
CREATE TABLE `limits` (
	`key` text PRIMARY KEY NOT NULL,
	`window` integer NOT NULL,
	`n` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` integer PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`text` text NOT NULL,
	`match` text NOT NULL,
	`ts` integer NOT NULL,
	FOREIGN KEY (`uid`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `throttle` ON `messages` (`uid`,`ts`);--> statement-breakpoint
CREATE INDEX `chat` ON `messages` (`match`,`id`);--> statement-breakpoint
CREATE TABLE `predictions` (
	`id` integer PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`game` integer NOT NULL,
	`innings` integer NOT NULL,
	`over` integer NOT NULL,
	`bucket` text NOT NULL,
	`start` integer NOT NULL,
	`finish` integer NOT NULL,
	`points` integer,
	`actual` text,
	FOREIGN KEY (`uid`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pick` ON `predictions` (`game`,`innings`,`over`,`uid`);--> statement-breakpoint
CREATE INDEX `settle` ON `predictions` (`points`,`finish`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`digest` text PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`uid`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password` text NOT NULL,
	`role` text DEFAULT 'fan' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);