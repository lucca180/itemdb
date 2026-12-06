'use client';

import { Badge, Flex, Icon, Text, Tooltip } from '@chakra-ui/react';
import { useFormatter, useTranslations } from 'next-intl';
import { FaArrowTrendDown, FaArrowTrendUp } from 'react-icons/fa6';
import { MdHelp } from 'react-icons/md';
import { IntervalFormatted } from '@components/Utils/IntervalFormatted';
import type {
  RestockPastSummary,
  RestockStatsSummary,
} from '@app/[locale]/restock/dashboard/types';
import { useAuth } from '@utils/auth';
import { msIntervalFormatted, restockShopInfo } from '@utils/utils';

type StatsCardProps = {
  label?: string;
  stat?: string;
  helpText?: string;
  blur?: boolean;
  hideOnMisses?: boolean;
  session: RestockStatsSummary;
  pastSession?: RestockPastSummary | null;
  type: string;
};

type StatsInfo = {
  label: string;
  stat: string | React.ReactNode;
  helpText?: string;
  labelTooltip?: string;

  badgeTooltip?: string;
  badgeIconType?: 'up' | 'down';
  badgeColor?: string;
  badgeStat?: string;
};

export const StatsCard = (props: StatsCardProps) => {
  const { userPref } = useAuth();
  const visiblePastSession = userPref?.dashboard_hidePrev ? null : props.pastSession;
  const shouldBlur = Boolean(props.blur || (props.hideOnMisses && userPref?.dashboard_hideMisses));

  const {
    labelTooltip,
    label,
    stat,
    badgeStat,
    badgeIconType,
    badgeColor,
    helpText,
    badgeTooltip,
  } = useStatsTypes(props.type, props.session, visiblePastSession);

  return (
    <Flex
      bg="blackAlpha.600"
      filter={shouldBlur ? 'blur(10px)' : undefined}
      borderRadius={'lg'}
      flexFlow={'column'}
      overflow={'hidden'}
    >
      <Flex pt={4} pb={1} px={3}>
        <Tooltip.Root positioning={{ placement: 'top' }} disabled={!labelTooltip}>
          <Tooltip.Trigger asChild>
            <Text color="whiteAlpha.700" fontSize={'xs'} cursor={'default'}>
              {label}
              {!!labelTooltip && <Icon as={MdHelp} verticalAlign={'middle'} ml={1} />}
            </Text>
          </Tooltip.Trigger>
          <Tooltip.Positioner>
            <Tooltip.Content bg="blackAlpha.900" color="white" fontSize="xs">
              {labelTooltip}
            </Tooltip.Content>
          </Tooltip.Positioner>
        </Tooltip.Root>
      </Flex>
      <Flex justifyContent={'space-between'} alignItems={'center'} flex={1} pb={4} px={3} gap={3}>
        <Text fontSize={'xl'} fontWeight={'semibold'}>
          {stat}
        </Text>
        {badgeStat && (
          <Tooltip.Root positioning={{ placement: 'top' }} disabled={!badgeTooltip}>
            <Tooltip.Trigger asChild>
              <Badge
                colorPalette={badgeColor}
                p={1}
                borderRadius={'lg'}
                display="flex"
                alignItems={'center'}
              >
                <Icon as={badgeIconType === 'up' ? FaArrowTrendUp : FaArrowTrendDown} mr={1} />
                {badgeStat}
              </Badge>
            </Tooltip.Trigger>
            <Tooltip.Positioner>
              <Tooltip.Content bg="blackAlpha.900" color="white" fontSize="xs">
                {badgeTooltip}
              </Tooltip.Content>
            </Tooltip.Positioner>
          </Tooltip.Root>
        )}
      </Flex>
      <Flex bg="blackAlpha.700" px={4} py={1} fontSize={'xs'} color="whiteAlpha.700">
        {helpText}
      </Flex>
    </Flex>
  );
};

const useStatsTypes = (
  type: string,
  sessionStats: RestockStatsSummary,
  pastSession?: RestockPastSummary | null
): StatsInfo => {
  const t = useTranslations();
  const formatter = useFormatter();

  let badgeData = {};
  switch (type) {
    case 'successRate': {
      const successRate = getSuccessRate(sessionStats.totalBought.count, sessionStats.totalClicks);

      if (pastSession && pastSession.totalClicks > 0) {
        const pastSuccessRate = getSuccessRate(
          pastSession.totalBoughtCount,
          pastSession.totalClicks
        );
        const diff = successRate - pastSuccessRate;

        if (diff !== 0) {
          badgeData = {
            badgeStat: `${Math.abs(diff).toFixed(1)}pp`,
            badgeIconType: diff > 0 ? 'up' : 'down',
            badgeColor: diff > 0 ? 'green' : 'red',
            badgeTooltip: t('Restock.from-x', {
              0: `${pastSuccessRate.toFixed(1)}%`,
            }),
          };
        }
      }

      return {
        label: t('Restock.success-rate'),
        stat: `${successRate.toFixed(1)}%`,
        helpText: t('Restock.success-rate-helper', {
          bought: formatter.number(sessionStats.totalBought.count),
          clicks: formatter.number(sessionStats.totalClicks),
        }),
        labelTooltip: t('Restock.success-rate-tooltip'),
        ...badgeData,
      };
    }
    case 'reactionTime':
      if (pastSession) {
        const diff = sessionStats.avgReactionTime - pastSession.avgReactionTime;
        const diffPercentage = getPercentDiff(diff, pastSession.avgReactionTime);

        if (diffPercentage !== null) {
          badgeData = {
            badgeStat: `${diffPercentage.toFixed(2)}%`,
            badgeIconType: diff > 0 ? 'up' : 'down',
            badgeColor: diff > 0 ? 'red' : 'green',
            badgeTooltip: t('Restock.from-x', {
              0: msIntervalFormatted(pastSession.avgReactionTime, true, 2),
            }),
          };
        }
      }

      return {
        label: t('Restock.avg-reaction-time'),
        stat: <IntervalFormatted ms={sessionStats.avgReactionTime} long precision={2} />,
        helpText: t('Restock.based-on-x-clicks', {
          x: formatter.number(sessionStats.totalClicks),
        }),
        labelTooltip: t('Restock.avg-reaction-time-tooltip'),
        ...badgeData,
      };
    case 'bestBuy':
      return {
        label: t('Restock.most-expensive-item-bought'),
        stat: `${formatter.number(sessionStats.mostExpensiveBought?.price ?? 0)} NP`,
        helpText: sessionStats.mostExpensiveBought?.name ?? t('Restock.none'),
        ...badgeData,
      };
    case 'refreshTime':
      if (pastSession) {
        const diff = sessionStats.avgRefreshTime - pastSession.avgRefreshTime;
        const diffPercentage = getPercentDiff(diff, pastSession.avgRefreshTime);

        if (diffPercentage !== null) {
          badgeData = {
            badgeStat: `${diffPercentage.toFixed(2)}%`,
            badgeIconType: diff > 0 ? 'up' : 'down',
            badgeColor: diff > 0 ? 'red' : 'green',
            badgeTooltip: t('Restock.from-x', {
              0: msIntervalFormatted(pastSession.avgRefreshTime, true, 2),
            }),
          };
        }
      }
      return {
        label: t('Restock.avg-refresh-time'),
        stat: <IntervalFormatted ms={sessionStats.avgRefreshTime} long precision={2} />,
        helpText: t('Restock.based-on-x-refreshs', {
          x: formatter.number(sessionStats.totalRefreshes),
        }),
        ...badgeData,
      };
    case 'clickedAndLost':
      if (pastSession) {
        const diff = sessionStats.totalLost.value - pastSession.totalLostValue;
        const diffPercentage = getPercentDiff(diff, pastSession.totalLostValue);

        if (diffPercentage !== null) {
          badgeData = {
            badgeStat: `${diffPercentage.toFixed(2)}%`,
            badgeIconType: diff > 0 ? 'up' : 'down',
            badgeColor: diff > 0 ? 'red' : 'green',
            badgeTooltip: t('Restock.from-x', {
              0: `${formatter.number(pastSession.totalLostValue)} NP`,
            }),
          };
        }
      }

      return {
        label: t('Restock.total-clicked-and-lost'),
        stat: `${formatter.number(sessionStats.totalLost?.value ?? 0)} NP`,
        helpText: `${formatter.number(sessionStats.totalLost.count)} ${t(
          'General.items'
        ).toLowerCase()}`,
        ...badgeData,
      };
    case 'worstClickedAndLost':
      return {
        label: t('Restock.most-expensive-clicked-and-lost'),
        stat: `${formatter.number(sessionStats.mostExpensiveLost?.price ?? 0)} NP`,
        helpText: sessionStats.mostExpensiveLost?.name ?? t('Restock.none'),
        ...badgeData,
      };
    case 'fastestBuy':
      if (pastSession) {
        const diff =
          (sessionStats.fastestBuy?.timediff ?? 0) - (pastSession.fastestBuyTimediff ?? 0);
        const diffPercentage = getPercentDiff(diff, pastSession.fastestBuyTimediff ?? 0);

        if (diffPercentage !== null) {
          badgeData = {
            badgeStat: `${diffPercentage.toFixed(2)}%`,
            badgeIconType: diff > 0 ? 'up' : 'down',
            badgeColor: diff > 0 ? 'red' : 'green',
            badgeTooltip: t('Restock.from-x', {
              0: msIntervalFormatted(pastSession.fastestBuyTimediff ?? 0, true, 2),
            }),
          };
        }
      }

      return {
        label: t('Restock.fastest-buy'),
        labelTooltip: t('Restock.fastest-buy-tooltip'),
        stat: <IntervalFormatted ms={sessionStats.fastestBuy?.timediff ?? 0} long precision={2} />,
        helpText: `${sessionStats.fastestBuy?.itemName ?? t('Restock.none')} ${t(
          'Restock.at'
        )} ${formatter.dateTime(sessionStats.fastestBuy?.timestamp ?? 0, {
          timeStyle: 'short',
          dateStyle: 'short',
          timeZone: 'America/Los_Angeles',
        })} NST`,
        ...badgeData,
      };
    case 'favoriteBuy':
      return {
        label: t('Restock.favorite-buy'),
        stat: `${sessionStats.favoriteItem.itemName ?? t('Restock.none')}`,
        helpText: t('Restock.favorite-buy-tooltip', {
          0: formatter.number(sessionStats.favoriteItem.count),
        }),
        ...badgeData,
      };
    case 'timeSpent':
      if (pastSession) {
        const diff = sessionStats.durationCount - pastSession.durationCount;
        const diffPercentage = getPercentDiff(diff, pastSession.durationCount);

        if (diffPercentage !== null) {
          badgeData = {
            badgeStat: `${diffPercentage.toFixed(2)}%`,
            badgeIconType: diff > 0 ? 'up' : 'down',
            badgeColor: 'green',
            badgeTooltip: t('Restock.from-x', {
              0: msIntervalFormatted(pastSession.durationCount, true, 2),
            }),
          };
        }
      }
      return {
        label: t('Restock.time-spent-restocking'),
        stat: msIntervalFormatted(sessionStats.durationCount, true, 2),
        helpText: `${msIntervalFormatted(sessionStats.mostPopularShop.durationCount, true, 2)} ${t(
          'Restock.at'
        )} ${restockShopInfo[sessionStats.mostPopularShop.shopId]?.name ?? t('Restock.unknown-shop')}`,
        ...badgeData,
      };
    case 'savedHaggling':
      if (pastSession) {
        const diff = sessionStats.totalHaggled - pastSession.totalHaggled;
        const diffPercentage = getPercentDiff(diff, pastSession.totalHaggled);

        if (diffPercentage !== null) {
          badgeData = {
            badgeStat: `${diffPercentage.toFixed(0)}%`,
            badgeIconType: diff > 0 ? 'up' : 'down',
            badgeColor: diff > 0 ? 'green' : 'red',
            badgeTooltip: t('Restock.from-x', {
              0: `${formatter.number(pastSession.totalHaggled)} NP`,
            }),
          };
        }
      }

      return {
        label: t('Restock.total-saved-haggling'),
        stat: `${formatter.number(sessionStats.totalHaggled ?? 0)} NP`,
        helpText: t('Restock.estimated-revenue-0', {
          0: `${formatter.number(sessionStats.estRevenue ?? 0)} NP`,
        }),
        ...badgeData,
      };
    default:
      return {
        label: 'Total Restocks',
        stat: '1',
        helpText: 'Total restocks made in this session',
      };
  }
};

const getSuccessRate = (boughtCount: number, totalClicks: number) => {
  if (!totalClicks) return 0;

  return (boughtCount / totalClicks) * 100;
};

const getPercentDiff = (diff: number, previousValue: number) => {
  if (!previousValue) return null;

  const percentDiff = Math.abs(diff / previousValue) * 100;
  return Number.isFinite(percentDiff) ? percentDiff : null;
};
