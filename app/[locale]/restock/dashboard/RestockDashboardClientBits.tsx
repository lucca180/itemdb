'use client';

import {
  Badge,
  Button,
  Center,
  Flex,
  Heading,
  HStack,
  Icon,
  Link,
  Tabs,
  Text,
  Tooltip,
} from '@chakra-ui/react';
import { useAtomValue } from 'jotai';
import { useTranslations } from 'next-intl';
import { type ReactNode, useTransition } from 'react';
import { FaEyeSlash } from 'react-icons/fa';
import { FaArrowTrendDown, FaArrowTrendUp } from 'react-icons/fa6';
import MainLink from '@components/Utils/MainLink';
import { useAuth } from '@utils/auth';
import type { PeriodFilter } from '@utils/restock';
import { useToast } from '@utils/theme/toast';
import { updateRestockDashboardFilter } from './actions';
import { showRestockScriptCtaAtom } from './scriptState';

export function RestockDashboardSignInButton({ children }: { children: ReactNode }) {
  const { openLogin } = useAuth();

  return (
    <Link asChild color="green.200">
      <button
        type="button"
        onClick={() => openLogin('restock-dashboard', { trigger: 'restock-dashboard-intro' })}
      >
        {children}
      </button>
    </Link>
  );
}

export function RestockShowAllShopsButton({ filter }: { filter: PeriodFilter }) {
  const t = useTranslations();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const showAllShops = () => {
    startTransition(async () => {
      try {
        await updateRestockDashboardFilter({ ...filter, shops: 'all' });
      } catch (err) {
        console.error(err);
        toast({
          id: 'restock-show-all-shops-error',
          title: t('General.error'),
          description: t('General.something-went-wrong-please-try-again-later'),
          status: 'error',
          duration: 5000,
          isClosable: true,
        });
      }
    });
  };

  return (
    <Button
      size="xs"
      mt={2}
      alignSelf="flex-start"
      variant="subtle"
      colorPalette="yellow"
      onClick={showAllShops}
      loading={isPending}
    >
      {t('Restock.show-all-shops')}
    </Button>
  );
}

type RestockProfitDiffBadgeProps = {
  isPositive: boolean;
  diffPercentageLabel: string;
  tooltipText: string;
};

export function RestockProfitDiffBadge({
  isPositive,
  diffPercentageLabel,
  tooltipText,
}: RestockProfitDiffBadgeProps) {
  const { userPref } = useAuth();

  if (userPref?.dashboard_hidePrev) return null;

  return (
    <Tooltip.Root positioning={{ placement: 'top' }}>
      <Tooltip.Trigger asChild>
        <Badge
          variant={'solid'}
          color={isPositive ? 'green.100' : 'red.200'}
          bg={'blackAlpha.500'}
          p={1}
          borderRadius={'lg'}
          display="flex"
          alignItems={'center'}
        >
          <Icon as={isPositive ? FaArrowTrendUp : FaArrowTrendDown} mr={1} />
          {diffPercentageLabel}
        </Badge>
      </Tooltip.Trigger>
      <Tooltip.Positioner>
        <Tooltip.Content bg="blackAlpha.900" color="white" fontSize="xs">
          {tooltipText}
          <Tooltip.Arrow>
            <Tooltip.ArrowTip />
          </Tooltip.Arrow>
        </Tooltip.Content>
      </Tooltip.Positioner>
    </Tooltip.Root>
  );
}

type RestockScriptCTAProps = {
  title: string;
  text: ReactNode;
  installNowLabel: string;
  learnMoreLabel: string;
};

export function RestockScriptCTA({
  title,
  text,
  installNowLabel,
  learnMoreLabel,
}: RestockScriptCTAProps) {
  const showScriptCTA = useAtomValue(showRestockScriptCtaAtom);

  if (!showScriptCTA) return null;

  return (
    <Flex
      bg="blackAlpha.400"
      p={3}
      borderRadius={'2xl'}
      alignItems={'center'}
      flexFlow="column"
      maxW="400px"
      gap={1}
      textAlign={'center'}
    >
      <Heading size="sm" color="green.50">
        {title}
      </Heading>
      <Text fontSize={'xs'} color="green.100">
        {text}
      </Text>
      <HStack>
        <Button
          asChild
          size="xs"
          colorPalette="white"
          variant={'ghost'}
          data-umami-event="script-cta"
          data-umami-event-label="install-now"
        >
          <a
            href="https://github.com/lucca180/itemdb/raw/main/userscripts/itemDataExtractor.user.js"
            target="_blank"
            rel="noreferrer"
          >
            {installNowLabel}
          </a>
        </Button>
        <Button
          asChild
          size="xs"
          colorPalette="white"
          variant={'ghost'}
          data-umami-event="script-cta"
          data-umami-event-label="contribute"
        >
          <MainLink href="/contribute">{learnMoreLabel}</MainLink>
        </Button>
      </HStack>
    </Flex>
  );
}

type RestockDashboardTabsProps = {
  labels: {
    restocks: string;
    losses: string;
    baits: string;
    shops: string;
  };
  restocksGrid: ReactNode;
  lossesPanel: ReactNode;
  baitsPanel: ReactNode;
  shopsPanel: ReactNode;
};

export function RestockDashboardTabs({
  labels,
  restocksGrid,
  lossesPanel,
  baitsPanel,
  shopsPanel,
}: RestockDashboardTabsProps) {
  const { userPref } = useAuth();
  const hideMisses = Boolean(userPref?.dashboard_hideMisses);

  const hiddenPlaceholder = (
    <Center flexFlow="column" h="300px">
      <Icon as={FaEyeSlash} fontSize="50px" color="gray.600" />
    </Center>
  );

  return (
    <Tabs.Root flex={1} variant="subtle" defaultValue="restocks">
      <Tabs.List>
        <Tabs.Trigger
          value="restocks"
          color="green.50"
          opacity={'0.5'}
          _selected={{ color: 'green.100', bg: 'blackAlpha.500', opacity: 1 }}
        >
          {labels.restocks}
        </Tabs.Trigger>
        <Tabs.Trigger
          value="losses"
          color="green.50"
          opacity={'0.5'}
          _selected={{ color: 'green.100', bg: 'blackAlpha.500', opacity: 1 }}
        >
          {labels.losses}
        </Tabs.Trigger>
        <Tabs.Trigger
          value="baits"
          color="green.50"
          opacity={'0.5'}
          _selected={{ color: 'green.100', bg: 'blackAlpha.500', opacity: 1 }}
        >
          {labels.baits}
        </Tabs.Trigger>
        <Tabs.Trigger
          value="shops"
          color="green.50"
          opacity={'0.5'}
          _selected={{ color: 'green.100', bg: 'blackAlpha.500', opacity: 1 }}
        >
          {labels.shops}
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="restocks" px={0}>
        <Flex gap={3} flexWrap="wrap" justifyContent={'center'}>
          {hideMisses ? hiddenPlaceholder : restocksGrid}
        </Flex>
      </Tabs.Content>
      <Tabs.Content value="losses" px={0}>
        <Flex gap={3} flexFlow="column" justifyContent={'center'}>
          {hideMisses ? hiddenPlaceholder : lossesPanel}
        </Flex>
      </Tabs.Content>
      <Tabs.Content value="baits" px={0}>
        <Flex gap={3} flexFlow="column" justifyContent={'center'}>
          {hideMisses ? hiddenPlaceholder : baitsPanel}
        </Flex>
      </Tabs.Content>
      <Tabs.Content value="shops" px={0}>
        {shopsPanel}
      </Tabs.Content>
    </Tabs.Root>
  );
}
