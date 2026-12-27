import { UserList } from '../../types';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Breadcrumbs } from './Breadcrumbs';
import { getOfficialListPage } from '@app/[locale]/lists/official/_categories/listPage';

type ListBreadcrumb = {
  list: UserList;
  show?: number;
  skipCurrent?: boolean;
  /** Required in App Router so BreadcrumbJsonLd does not use next/head. */
  useAppDir?: boolean;
};

export const ListBreadcrumb = (props: ListBreadcrumb) => {
  const { list, show, skipCurrent, useAppDir } = props;
  const t = useTranslations();
  const locale = useLocale();

  const breadcrumbList = useMemo(() => {
    const breadList: { position: number; name: string; item: string; skip?: boolean }[] = [
      {
        position: 1,
        name: t('Layout.home'),
        item: '/',
      },
      {
        position: 2,
        name: t('General.official-lists'),
        item: '/lists/official',
      },
    ];

    const page = getOfficialListPage(list);
    if (page) breadList.push({ position: 3, name: page.name, item: page.href });
    if (!skipCurrent)
      breadList.push({
        position: breadList.length + 1,
        name: list.name,
        item: `/lists/official/${list.slug ?? list.internal_id}`,
      });

    if (show) {
      // if show is defined, we only want to show the last `show` items in the breadcrumb, so we mark the others with skip
      breadList.forEach((crumb) => {
        if (crumb.position <= breadList.length - show) {
          crumb.skip = true;
        }
      });
    }

    return breadList;
  }, [list, t, locale, show, skipCurrent]);

  return (
    <Breadcrumbs breadcrumbList={breadcrumbList} linkLast={skipCurrent} useAppDir={useAppDir} />
  );
};
