import { Suspense } from 'react';
import ItemOfficialLists from '@components/Items/ItemOfficialList';
import { getOfficialItemLists, loadItemListContexts } from '@app/_components/Item/loadUtils';
import { getCachedTodayNST } from '@utils/getCachedNow';
import { shouldShowTradeLists } from '@utils/utils';
import { DeferredItemSection } from '@app/_components/Item/page/DeferredItemSection';
import type { ItemData } from '@types';

type Props = {
  item: ItemData;
};

export function ItemOfficialListsSection({ item }: Props) {
  return (
    <Suspense fallback={null}>
      <ItemOfficialListsSectionContent item={item} />
    </Suspense>
  );
}

async function ItemOfficialListsSectionContent({ item }: Props) {
  const lists = await getOfficialItemLists(
    item.internal_id,
    shouldShowTradeLists(item, await getCachedTodayNST())
  );
  const contexts = lists.length
    ? await loadItemListContexts(
        item.internal_id,
        lists.map((list) => list.internal_id)
      )
    : {};
  // an empty list still renders: the card becomes a "make your list official" CTA
  return (
    <DeferredItemSection>
      <ItemOfficialLists item={item} lists={lists} contexts={contexts} />
    </DeferredItemSection>
  );
}
