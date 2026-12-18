import type { IconType } from 'react-icons';
import { LuBookMarked, LuBookOpen, LuStamp, LuUtensils } from 'react-icons/lu';
import type { ListQuickFilterPreset } from '@utils/list/listQuickFilters';

export const LIST_QUICK_FILTER_ICONS: Record<ListQuickFilterPreset, IconType> = {
  gourmet: LuUtensils,
  album: LuStamp,
  book: LuBookOpen,
  booktastic: LuBookMarked,
};
