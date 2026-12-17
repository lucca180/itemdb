import { LuHourglass } from 'react-icons/lu';
import { getTranslations } from 'next-intl/server';
import ItemStatusNotice from '@app/_components/Item/ItemStatusNotice';
import type { ItemData } from '@types';

type UnreleasedNoticeProps = {
  item: Pick<ItemData, 'color'>;
};

/** Body of the price / NC trade card for `unreleased` items. */
export async function UnreleasedNotice({ item }: UnreleasedNoticeProps) {
  const t = await getTranslations();

  return (
    <ItemStatusNotice
      item={item}
      icon={<LuHourglass size={24} aria-hidden />}
      title={t('ItemPage.unreleased-title')}
      description={t('ItemPage.unreleased-text')}
    />
  );
}

export default UnreleasedNotice;
