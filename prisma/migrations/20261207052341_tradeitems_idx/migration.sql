-- CreateIndex
CREATE INDEX `TradeItems_item_iid_addedAt_trade_id_idx` ON `TradeItems`(`item_iid`, `addedAt`, `trade_id`);
