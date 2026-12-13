-- CreateTable
CREATE TABLE `SlugRedirect` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` ENUM('item', 'official_list') NOT NULL,
    `oldSlug` VARCHAR(191) NOT NULL,
    `targetId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SlugRedirect_kind_targetId_idx`(`kind`, `targetId`),
    UNIQUE INDEX `SlugRedirect_kind_oldSlug_key`(`kind`, `oldSlug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
