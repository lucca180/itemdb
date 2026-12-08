-- CreateIndex
CREATE INDEX `SaleStats_item_iid_isLatest_stats_idx` ON `SaleStats`(`item_iid`, `isLatest`, `stats`);
