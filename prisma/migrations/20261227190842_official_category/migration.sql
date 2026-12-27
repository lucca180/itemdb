-- AlterTable
ALTER TABLE `userlist` ADD COLUMN `official_category` VARCHAR(100) NULL;

-- CreateIndex
CREATE INDEX `UserList_official_category_official_idx` ON `UserList`(`official_category`, `official`);
