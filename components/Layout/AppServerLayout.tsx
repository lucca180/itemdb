import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { Flex, Text } from '@chakra-ui/react';
import NextImage from 'next/image';
import { getTranslations } from 'next-intl/server';
import { Link } from '@i18n/navigation';
import mtLogo from '@assets/magnetismo-logo.png';
import brasil from '@assets/icons/brasil.png';
import { AppSiteAlert } from '@components/Layout/siteAlert';
import { AuthButtonSkeleton } from '@components/Layout/AuthButtonSkeleton';
import { LayoutAuthServer } from '@components/Layout/LayoutAuthServer';
import { LayoutCopyrightYear } from '@components/Layout/LayoutCopyrightYear';
import { LAYOUT_MAIN_COLOR_CSS_VAR, LayoutFrame } from '@components/Layout/LayoutFrame';
import { LayoutLocale } from '@components/Layout/LayoutLocale';
import { LayoutLogoContent } from '@components/Layout/LayoutLogoContent';
import {
  getLayoutFooterColumns,
  getLayoutNavSections,
  type LayoutFooterColumn,
  type LayoutNavSection,
} from '@components/Layout/layoutData';
import { DropdownButton, DropdownOption } from '@components/Menus/HeaderDropdown';
import { SearchBar } from '@components/Search/SearchBar';
import FeedbackButton from '@components/Feedback/FeedbackButton';
import MainLink from '@components/Utils/MainLink';
import { localizeInternalHref, type AppLocale } from '@utils/locales';
import { SiteAlertBar } from './SiteAlertBar';

type AppServerLayoutProps = {
  locale: string;
  children?: ReactNode;
  /** Plain `<a>` links, for pages rendered outside the locale layout (global-not-found). */
  hardNavigation?: boolean;
};

export default async function AppServerLayout({
  locale,
  children,
  hardNavigation,
}: AppServerLayoutProps) {
  const t = await getTranslations();
  const translate = (key: string) => t(key);

  return (
    <LayoutFrame
      siteAlert={
        <Suspense fallback={<SiteAlertBar />}>
          <AppSiteAlert locale={locale} />
        </Suspense>
      }
      logo={<LayoutLogo locale={locale as AppLocale} hardNavigation={hardNavigation} />}
      search={<SearchBar />}
      auth={
        <Suspense fallback={<AuthButtonSkeleton />}>
          <LayoutAuthServer />
        </Suspense>
      }
      navigation={
        <LayoutNavMenu sections={getLayoutNavSections(translate)} hardNavigation={hardNavigation} />
      }
      footer={
        <LayoutFooter
          madeInLabel={t('Layout.made-in')}
          byLabel={t('Layout.by')}
          columns={getLayoutFooterColumns(translate)}
          hardNavigation={hardNavigation}
        />
      }
    >
      {children}
    </LayoutFrame>
  );
}

function LayoutLogo({ locale, hardNavigation }: { locale: AppLocale; hardNavigation?: boolean }) {
  if (hardNavigation) {
    return (
      <a href={localizeInternalHref('/', locale)} style={{ flex: '0 0 auto' }}>
        <LayoutLogoContent />
      </a>
    );
  }

  return (
    <Link href="/" style={{ flex: '0 0 auto' }} data-testid="layout-home-link">
      <LayoutLogoContent />
    </Link>
  );
}

function LayoutNavMenu({
  sections,
  hardNavigation,
}: {
  sections: LayoutNavSection[];
  hardNavigation?: boolean;
}) {
  return (
    <>
      {sections.map((section) => (
        <DropdownButton
          key={section.href}
          bg={section.options?.length ? `var(${LAYOUT_MAIN_COLOR_CSS_VAR})` : undefined}
          label={section.label}
          href={section.href}
          hardNavigation={hardNavigation}
        >
          {section.options?.map((option, index) => (
            <DropdownOption
              key={`${section.href}-${option.href}-${index}`}
              label={option.label}
              href={option.href}
              trackEventLabel={option.trackEventLabel}
              newUntil={option.newUntil}
              hardNavigation={hardNavigation}
            />
          ))}
        </DropdownButton>
      ))}
    </>
  );
}

function LayoutFooter({
  madeInLabel,
  byLabel,
  columns,
  hardNavigation,
}: {
  madeInLabel: string;
  byLabel: string;
  columns: LayoutFooterColumn[];
  hardNavigation?: boolean;
}) {
  const rgb = [74, 85, 104];

  return (
    <Flex
      as="footer"
      p={3}
      pt={10}
      mt={8}
      bgGradient={`linear-gradient(to bottom,rgba(0,0,0,0) 0,rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]},.6) 80%)`}
    >
      <Flex
        w="full"
        maxW="8xl"
        marginX="auto"
        py={3}
        justifyContent="space-evenly"
        flexFlow={['column', 'column', 'row']}
        gap={[6, 6, 20]}
      >
        <Flex
          flexFlow="column"
          textAlign={['center', 'center', 'right']}
          gap={4}
          justifyContent="center"
          alignItems={['center', 'center', 'flex-end']}
        >
          <MainLink href="https://magnetismotimes.com/" isExternal>
            <NextImage src={mtLogo} width={202} height={50} alt="Magnetismo Times logo" />
          </MainLink>
          <Text as="p" fontSize="xs" color="gray.500" position="relative">
            {madeInLabel}{' '}
            <NextImage
              src={brasil}
              alt="Brasil Flag"
              width={18}
              style={{ display: 'inline', verticalAlign: 'middle', margin: '0 0px' }}
            />{' '}
            {byLabel}{' '}
            <MainLink href="https://magnetismotimes.com/" isExternal>
              Magnetismo Times
            </MainLink>
            <br />© 1999-
            <LayoutCopyrightYear /> NeoPets, Inc. All rights reserved. Used with permission.
          </Text>
          <Flex alignItems="flex-end" gap={4}>
            <FeedbackButton size="xs" flex="1" h="25px" borderRadius="md" />
            <Suspense fallback={null}>
              <LayoutLocale />
            </Suspense>
          </Flex>
        </Flex>

        <Flex
          flexFlow="row"
          gap={[3, 12]}
          justifyContent="center"
          css={{ '& a:hover': { textDecoration: 'underline' } }}
        >
          {columns.map((column) => (
            <Flex
              key={column.title}
              flex="1"
              flexFlow="column"
              fontSize="xs"
              gap={2}
              color="gray.300"
            >
              <Text as="p" fontSize="xs" mb={2} textTransform="uppercase" color="gray.500">
                <b>{column.title}</b>
              </Text>
              {column.links.map((link, index) => (
                <MainLink
                  key={`${column.title}-${link.href}-${index}`}
                  prefetch={false}
                  href={link.href}
                  isExternal={link.isExternal}
                  trackEvent="footer-links"
                  trackEventLabel={link.trackEventLabel}
                  hardNavigation={hardNavigation}
                >
                  {link.label}
                </MainLink>
              ))}
            </Flex>
          ))}
        </Flex>
      </Flex>
    </Flex>
  );
}
