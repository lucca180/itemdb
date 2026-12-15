import { getTranslations } from 'next-intl/server';
import { getCurrentSiteAlert, type SiteAlertConfig } from '@utils/siteAlert';
import { getLocalizedHref, isLocalizableHref, type AppLocale } from '@utils/locales';
import { cacheLifeUntil } from '@utils/getCachedNow';
import { getNextNSTDayStart } from '@utils/utils';
import { SiteAlertBar } from './SiteAlertBar';
import { Link } from '@chakra-ui/react';
import { FaArrowRight } from 'react-icons/fa';

const LINK_BUTTON_LAYOUT = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  px: '8px',
  py: '2px',
  lineHeight: 1.2,
};

/**
 * Read in the root layout, so its lifetime caps every page's shell. The alert depends only on the
 * NST date: cache it until the next NST midnight.
 */
export async function getCachedSiteAlert(): Promise<SiteAlertConfig> {
  'use cache';
  const now = Date.now();
  cacheLifeUntil(getNextNSTDayStart(now), now);
  return getCurrentSiteAlert(now);
}

function getAlertHref(link: string, locale: AppLocale) {
  if (!isLocalizableHref(link)) {
    return link;
  }

  return getLocalizedHref(link, locale);
}

type AppSiteAlertProps = {
  locale: string;
};

export async function AppSiteAlert({ locale }: AppSiteAlertProps) {
  const [t, alert] = await Promise.all([getTranslations({ locale }), getCachedSiteAlert()]);

  const appLocale = locale as AppLocale;

  const linkHref = getAlertHref(alert.link, appLocale);

  const isExternal = !isLocalizableHref(linkHref);

  return (
    <SiteAlertBar alert={alert} linkHref={linkHref}>
      {!!alert.message &&
        t.rich(`SiteAlert.${alert.message}`, {
          b: (children) => <b>{children}</b>,

          Link: (children) => (
            <Link
              asChild
              fontWeight="bold"
              data-umami-event="site-alert-click"
              data-umami-event-label={alert.message}
              _hover={{ textDecoration: alert.linkButton ? 'none' : 'underline' }}
              color={alert.color}
              css={alert.linkButton && [LINK_BUTTON_LAYOUT, alert.linkButton]}
            >
              <a
                href={linkHref}
                style={{ fontWeight: 'bold' }}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
              >
                {children}
                {alert.linkButton && <FaArrowRight size={9} aria-hidden />}
              </a>
            </Link>
          ),
        })}
    </SiteAlertBar>
  );
}
