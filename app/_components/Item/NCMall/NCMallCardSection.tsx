import { Suspense } from 'react';
import NcMallCard from '@components/Items/NCMallCard';
import { loadNCMallData } from '@app/_components/Item/loadUtils';
import { getNCMallDataDates } from '@app/_components/Item/NCMall/getNCMallDataDates';
import { getCachedTodayNST } from '@utils/getCachedNow';
import type { ItemData } from '@types';

type Props = {
  item: ItemData;
};

export function NCMallCardSection({ item }: Props) {
  if (!item.isNC) return null;

  return (
    <Suspense fallback={null}>
      <NCMallCardSectionContent item={item} />
    </Suspense>
  );
}

async function NCMallCardSectionContent({ item }: Props) {
  // Mall sales and discounts end at 23:59 NST: the NST day is enough to tell if they are on.
  const [ncMallData, now] = await Promise.all([
    loadNCMallData(item.internal_id),
    getCachedTodayNST(),
  ]);
  if (!ncMallData) return null;

  const { startDate, endDate } = getNCMallDataDates({
    saleBegin: ncMallData.saleBegin,
    saleEnd: ncMallData.saleEnd,
    discountBegin: ncMallData.discountBegin,
    discountEnd: ncMallData.discountEnd,
    active: ncMallData.active,
    updatedAt: ncMallData.updatedAt,
    firstSeen: item.firstSeen,
  });

  return (
    <NcMallCard
      item={item}
      ncMallData={ncMallData}
      now={now}
      startDate={startDate}
      endDate={endDate}
    />
  );
}

export default NCMallCardSection;
