import { getTranslations } from 'next-intl/server';
import { MyListsCard } from '@app/_components/Item/MyLists/MyListsCard';
import { getItemMyLists } from '@pages/api/v1/items/[id_name]/mylists';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { DeferredItemSection } from '@app/_components/Item/page/DeferredItemSection';
import { isChecklist } from '@utils/list/dynamicListLabels';
import type { ItemData, ObligatoryUserList } from '@types';

type Props = {
  item: ItemData;
};

function getListSortRank(list: ObligatoryUserList): number {
  if (isChecklist(list)) {
    return list.itemInfo[0]?.isHidden ? 0 : 1;
  }
  if (list.purpose === 'seeking') return 2;
  if (list.purpose === 'trading') return 3;
  return 4;
}

function sortMyLists(lists: ObligatoryUserList[]): ObligatoryUserList[] {
  return [...lists].sort((a, b) => {
    const rankDiff = getListSortRank(a) - getListSortRank(b);
    if (rankDiff !== 0) return rankDiff;

    const updatedDiff = new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    if (updatedDiff !== 0) return updatedDiff;

    return a.name.localeCompare(b.name);
  });
}

export async function MyListsSection({ item }: Props) {
  const [{ user }, t] = await Promise.all([getServerCurrentUser(), getTranslations()]);

  if (!user) return null;

  const lists = sortMyLists(
    (await getItemMyLists(item.internal_id, user)).filter((list) => !list.official)
  );

  if (!lists.length) return null;

  const labels = {
    title: t('Layout.my-lists'),
    changesSaved: t('General.changes-saved'),
    somethingWentWrong: t('General.something-went-wrong'),
    tryAgainLater: t('General.try-again-later'),
    saving: t('General.saving'),
    hidden: t('Lists.hidden'),
    collected: t('Lists.collected'),
    pending: t('ItemPage.checklist-pending'),
    highlight: t('Lists.highlight'),
    markAsHidden: t('ItemPage.mark-as-hidden'),
    unmarkAsHidden: t('ItemPage.unmark-as-hidden'),
    markAsCollected: t('Lists.mark-as-collected'),
    unmarkAsCollected: t('Lists.unmark-as-collected'),
    markAsHighlight: t('ItemPage.mark-as-highlight'),
    unmarkAsHighlight: t('ItemPage.unmark-as-highlight'),
    changeQuantity: t('ItemPage.change-quantity'),
    deleteFromList: t('ItemPage.delete-from-list'),
    seeking: t('ItemPage.seeking'),
    trading: t('ItemPage.trading'),
    private: t('General.private'),
    unlisted: t('General.unlisted'),
    dynamicList: t('General.dynamic-list'),
    checklist: t('DynamicList.checklist'),
  };

  return (
    <DeferredItemSection>
      <MyListsCard item={item} labels={labels} lists={lists} />
    </DeferredItemSection>
  );
}
