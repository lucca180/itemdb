'use client';

import { Badge, Flex, HStack, Image, Link, Text, Tooltip } from '@chakra-ui/react';
import Color from 'color';
import { differenceInMilliseconds } from 'date-fns';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { MdHelp } from 'react-icons/md';
import MainLink from '@components/Utils/MainLink';
import type { RestockSession } from '@types';
import { getNpPriceValue, getRestockProfitV2 } from '@utils/item/v2';
import type { RestockDashboardItem } from '@app/[locale]/restock/dashboard/types';
import { msIntervalFormatted } from '@utils/utils';

type Props = {
  item: RestockDashboardItem;
  clickData: RestockSession['clicks'][0];
  restockItem: RestockSession['items'][0];
  disablePrefetch?: boolean;
};

const RestockItem = (props: Props) => {
  const t = useTranslations();
  const format = useFormatter();

  const { item, clickData, restockItem, disablePrefetch } = props;
  const rgb = Color(item.colorHex ?? '#4A5568')
    .rgb()
    .array();
  const itemPrice = getNpPriceValue(item.price);

  const profit = useMemo(() => {
    if (clickData.buy_price && itemPrice) {
      return itemPrice - clickData.buy_price;
    } else if (clickData.buy_timestamp && itemPrice) {
      return getRestockProfitV2(item, false, clickData.buy_timestamp);
    }
    return null;
  }, [item, itemPrice, clickData]);

  const isBait = profit !== null && profit <= 0;

  const boughtTime = restockItem
    ? differenceInMilliseconds(
        new Date(clickData.buy_timestamp ?? 0),
        new Date(restockItem.timestamp)
      )
    : -1;

  const lostHaggle = restockItem
    ? differenceInMilliseconds(
        new Date(clickData.haggle_timestamp ?? 0),
        new Date(restockItem.timestamp)
      )
    : -1;

  const lostNoHaggle = restockItem
    ? differenceInMilliseconds(
        new Date(clickData.soldOut_timestamp ?? 0),
        new Date(restockItem.timestamp)
      )
    : -1;

  return (
    <Link asChild _hover={{ textDecoration: 'none' }} w="100%">
      <MainLink
        prefetch={!disablePrefetch ? undefined : false}
        href={'/item/' + (item.slug ?? item.internal_id)}
      >
        <Flex
          bg="gray.700"
          p={2}
          bgImage={`linear-gradient(to right, rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.5), rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.35) 99%)`}
          borderRadius={'md'}
          boxShadow={'sm'}
          gap={2}
          w="100%"
        >
          <Image src={item.image.url} alt="" boxSize="50px" objectFit="cover" borderRadius="md" />
          <Flex
            alignItems={'flex-start'}
            gap={1}
            flexFlow={'column'}
            justifyContent={'center'}
            textAlign={'left'}
          >
            <HStack>
              <Text as="span" fontSize={'md'}>
                {item.name}
              </Text>
              {itemPrice && <Badge>{format.number(itemPrice)} NP</Badge>}
              {isBait && (
                <Tooltip.Root positioning={{ placement: 'top' }}>
                  <Tooltip.Trigger asChild>
                    <Badge colorPalette="red" display="flex" alignItems={'center'} gap={1}>
                      {format.number(profit)} NP <MdHelp size={'0.7rem'} />
                    </Badge>
                  </Tooltip.Trigger>
                  <Tooltip.Positioner>
                    <Tooltip.Content bg="gray.700" color="white" fontSize="xs">
                      {profit > 0
                        ? t('Restock.estimated-profit-is-less-than')
                        : t('Restock.estimated-loss')}
                      <Tooltip.Arrow>
                        <Tooltip.ArrowTip />
                      </Tooltip.Arrow>
                    </Tooltip.Content>
                  </Tooltip.Positioner>
                </Tooltip.Root>
              )}
            </HStack>

            {boughtTime > 0 && (
              <Text as="span" fontSize={'xs'}>
                {t.rich('Restock.bought-in-x-at-y', {
                  b: (children) => <b>{children}</b>,
                  x: restockItem.notTrust ? '???' : msIntervalFormatted(boughtTime, true, 2),
                  y:
                    format.dateTime(clickData.buy_timestamp ?? 0, {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: 'numeric',
                      timeZone: 'America/Los_Angeles',
                    }) + ' NST',
                })}
              </Text>
            )}

            {boughtTime < 0 && lostHaggle > 0 && (
              <Text as="span" fontSize={'xs'}>
                {t.rich('Restock.lost-haggling', {
                  b: (children) => <b>{children}</b>,
                  x: restockItem.notTrust ? '???' : msIntervalFormatted(lostHaggle, true, 2),
                  y:
                    format.dateTime(clickData.haggle_timestamp ?? 0, {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: 'numeric',
                      timeZone: 'America/Los_Angeles',
                    }) + ' NST',
                })}
              </Text>
            )}

            {boughtTime < 0 && lostHaggle < 0 && lostNoHaggle > 0 && (
              <Text as="span" fontSize={'xs'}>
                {t.rich('Restock.lost-no-haggle', {
                  b: (children) => <b>{children}</b>,
                  x: restockItem.notTrust ? '???' : msIntervalFormatted(lostNoHaggle, true, 2),
                  y:
                    format.dateTime(clickData.soldOut_timestamp ?? 0, {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: 'numeric',
                      timeZone: 'America/Los_Angeles',
                    }) + ' NST',
                })}
              </Text>
            )}
          </Flex>
        </Flex>
      </MainLink>
    </Link>
  );
};

export default RestockItem;
