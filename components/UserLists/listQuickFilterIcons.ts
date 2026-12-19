import type { IconType } from 'react-icons';
import { BsPostageFill } from 'react-icons/bs';
import { FaBookBookmark, FaBookOpen, FaDrumstickBite } from 'react-icons/fa6';
import type { ListQuickFilterPreset } from '@utils/list/listQuickFilters';

export const LIST_QUICK_FILTER_ICONS: Record<ListQuickFilterPreset, IconType> = {
  gourmet: FaDrumstickBite,
  album: BsPostageFill,
  book: FaBookOpen,
  booktastic: FaBookBookmark,
};
