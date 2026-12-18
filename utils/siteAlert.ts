import type { SystemStyleObject } from '@chakra-ui/react';
import { getDateNST } from '@utils/utils';

export type SiteAlertConfig = {
  message: string;
  link: string;
  img: { src: string; h: number; w: number } | null;
  /** Shown when there is no `img`. A key, not a component: the alert goes through `use cache`. */
  icon?: 'backward';
  bg: string;
  color: string;
  /** Turns the text link into a button with an arrow. */
  linkButton?: SystemStyleObject;
};

export const siteAlerts = {
  default: {
    message: '',
    link: '',
    img: null,
    bg: 'gray.900',
    color: 'white',
  },
  hpd: {
    message: 'hpd',
    link: '/restock',
    img: {
      src: 'https://images.neopets.com/themes/h5/altadorcup/images/shop-icon.png',
      h: 28,
      w: 28,
    },
    bg: 'green.300',
    color: 'blackAlpha.900',
  },
  tyrannia: {
    message: 'tyrannian-victory',
    link: '/restock',
    img: {
      src: 'https://images.neopets.com/themes/h5/tyrannia/images/shop-icon.png',
      h: 28,
      w: 28,
    },
    bg: 'orange.300',
    color: 'blackAlpha.900',
  },
  usuki: {
    message: 'usuki-day',
    link: '/restock/usukiland',
    img: {
      src: 'https://images.neopets.com/neoboards/avatars/usukicon_usuls.gif',
      h: 28,
      w: 28,
    },
    bg: 'pink.400',
    color: 'blackAlpha.900',
  },
  faerieFestival: {
    message: 'faerie-festival',
    link: '/restock',
    img: {
      src: 'https://images.neopets.com/themes/h5/destroyedfestival/images/shop-icon.png',
      h: 28,
      w: 28,
    },
    bg: 'purple.200',
    color: 'blackAlpha.900',
  },
  halloween: {
    message: 'halloween',
    link: '/restock',
    img: {
      src: 'https://images.neopets.com/themes/h5/hauntedwoods/images/shop-icon.svg',
      h: 28,
      w: 28,
    },
    bg: 'red.900',
    color: 'whiteAlpha.900',
  },
  hiddenTower: {
    message: 'hiddenTower',
    link: '/lists/official/hidden-tower',
    img: {
      src: 'https://images.neopets.com/themes/h5/birthday/images/inventory-icon.png',
      h: 28,
      w: 28,
    },
    bg: 'pink.300',
    color: 'blackAlpha.800',
  },
  review2026: {
    message: 'review2026',
    link: '/review',
    img: null,
    icon: 'backward',
    bg: '#F3F0E6',
    color: '#0F1F18',
    // same look as the chapter buttons on /review: lime, ink outline and hard offset shadow
    linkButton: {
      bg: '#D2FF72',
      color: '#0F1F18',
      border: '1.5px solid #0F1F18',
      borderRadius: '7px',
      boxShadow: '2px 2px 0 #0F1F18',
      transition: 'transform 0.14s, box-shadow 0.14s',
      _hover: {
        transform: 'translate(-1px, -1px)',
        boxShadow: '3px 3px 0 #0F1F18',
      },
      _active: { transform: 'translate(2px, 2px)', boxShadow: 'none' },
    },
  },
} as const;

/** Alert for the NST day of `now`: it only changes at NST midnight. */
export function getCurrentSiteAlert(now = Date.now()) {
  const todayNST = getDateNST(now);
  // until the end of 2026-12-18 (NST), over the Hidden Tower day
  if (todayNST.getFullYear() === 2026 && todayNST.getMonth() === 11 && todayNST.getDate() <= 18)
    return siteAlerts.review2026;
  if (isThirdWednesday(todayNST)) return siteAlerts.hiddenTower;
  if (todayNST.getDate() === 3) return siteAlerts.hpd;
  if (todayNST.getMonth() === 4 && todayNST.getDate() === 12) return siteAlerts.tyrannia;
  if (todayNST.getMonth() === 7 && todayNST.getDate() === 20) return siteAlerts.usuki;
  if (todayNST.getMonth() === 8 && todayNST.getDate() === 20) return siteAlerts.faerieFestival;
  if (todayNST.getMonth() === 9 && todayNST.getDate() === 31) return siteAlerts.halloween;

  return siteAlerts.default;
}

function isThirdWednesday(date: Date) {
  const dayOfWeek = date.getDay();
  const dayOfMonth = date.getDate();

  if (dayOfWeek !== 3) {
    return false;
  }

  return dayOfMonth >= 15 && dayOfMonth <= 21;
}
