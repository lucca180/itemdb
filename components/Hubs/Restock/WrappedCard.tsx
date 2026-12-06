'use client';

import { Box, Flex, Heading, Image, Text } from '@chakra-ui/react';
import Color from 'color';
import { useTranslations } from 'next-intl';
import { type Ref, useMemo } from 'react';
import { useAuth } from '@utils/auth';
import { getNpPriceValue } from '@utils/item/v2';
import type { RestockWrappedStats } from '@app/[locale]/restock/dashboard/types';
import { restockShopInfo } from '@utils/utils';

type RestockWrappedCardProps = {
  stats: RestockWrappedStats;
  innerRef?: Ref<HTMLDivElement> | undefined;
  bgGradient?: string;
  timePeriod?: number;
};

const intl = Intl.NumberFormat();
const fontCss = `
@font-face {
    font-family: "Cocogoose";
    src: url("/fonts/cocogoose.ttf") format("truetype");
    font-style: medium;
    font-display: swap;
  }`;

export const RestockWrappedCard = (props: RestockWrappedCardProps) => {
  const t = useTranslations();

  const { stats, innerRef, bgGradient, timePeriod } = props;
  const { user } = useAuth();

  const hasWrapped = useMemo(() => {
    if (!stats) return false;
    if (!stats.mostExpensiveBought) return false;

    return true;
  }, [stats]);

  const mainColor = Color(stats.mostExpensiveBought?.colorHex ?? '#79dbaf')
    .lightness(72)
    .saturationl(70);

  if (!hasWrapped || !user) return null;

  return (
    <Flex
      w={325}
      h={450}
      bg={mainColor.hex()}
      bgImage={bgGradient}
      color={mainColor.isLight() ? 'blackAlpha.800' : 'whiteAlpha.800'}
      p={3}
      flexFlow={'column'}
      borderRadius={'md'}
      ref={innerRef}
      position={'relative'}
    >
      <style>{fontCss}</style>
      <Box
        position={'absolute'}
        w="325px"
        left={0}
        top={0}
        h="450px"
        bgImage={`url("/img/noise.svg")`}
        zIndex={0}
        borderRadius={'md'}
        opacity={0.67}
      />
      <Flex w="100%" h="100%" flexFlow={'column'} gap={4} zIndex={1}>
        <Flex alignItems={'center'} gap={2}>
          <Flex gap={2} alignItems={'baseline'} display="inline-flex">
            <Text fontSize={'sm'} fontWeight={'500'}>
              {user.username ?? 'itemdb user'}
            </Text>
            {timePeriod && (
              <Text fontSize={'xs'} p={0}>
                {timePeriod > 1
                  ? t('General.last-x-days', { x: timePeriod })
                  : t('General.last-x-hours', { x: timePeriod * 24 })}
              </Text>
            )}
          </Flex>
        </Flex>
        <Flex position={'relative'} h={'80px'}>
          <Box position={'relative'} flex={1}>
            {stats.hottestBought.slice(0, 5).map((entry, i) => (
              <Image
                position={'absolute'}
                src={entry.item.image.url}
                key={i}
                zIndex={5 - i}
                left={i * 50 + 20 + 'px'}
                top={i * 2.5 + 'px'}
                w={80 - i * 5 + 'px'}
                h={80 - i * 5 + 'px'}
                alt={entry.item.name}
                borderRadius={'md'}
              />
            ))}
          </Box>
        </Flex>
        <Flex flexFlow={'column'}>
          <Heading size="md" color={mainColor.lightness(65).negate().hex()} fontWeight={900}>
            {t('Restock.hottest-buys').toUpperCase()}
          </Heading>
          <Flex mt={3} minH={'120px'}>
            <Flex w="50%" flexFlow="column" gap={1}>
              {stats.hottestBought.slice(0, 5).map((entry, index) => (
                <Text
                  fontSize={'sm'}
                  fontWeight={700}
                  key={index}
                  textOverflow={'ellipsis'}
                  overflow={'hidden'}
                  whiteSpace={'nowrap'}
                >
                  {entry.item.name}
                </Text>
              ))}
            </Flex>
            <Flex w="50%" flexFlow="column" gap={1}>
              {stats.hottestBought.slice(0, 5).map((entry, index) => (
                <Text fontSize={'sm'} key={index} textAlign={'right'}>
                  {intl.format(getNpPriceValue(entry.item.price) ?? 0)} NP
                </Text>
              ))}
            </Flex>
          </Flex>
        </Flex>
        <Flex mt={3}>
          <Flex flexFlow="column" flex="1 0 0" gap={1}>
            <Heading size="sm" color={mainColor.lightness(65).negate().hex()} fontWeight={900}>
              {t('Restock.est-revenue').toUpperCase()}
            </Heading>
            <Text fontSize={'lg'} fontWeight={700}>
              {intl.format(stats.estRevenue)} NP
            </Text>
          </Flex>
          <Flex flexFlow="column" flex="1 0 0" alignItems={'flex-end'} gap={1}>
            <Heading size="sm" color={mainColor.lightness(65).negate().hex()} fontWeight={900}>
              {t('Restock.favorite-shop').toUpperCase()}
            </Heading>
            <Text fontSize={'md'} fontWeight={700} textAlign={'right'}>
              {restockShopInfo[stats.mostPopularShop.shopId]?.name ?? t('Restock.unknown-shop')}
            </Text>
          </Flex>
        </Flex>
        <Flex flex={1} alignItems={'flex-end'} opacity={0.9}>
          <Flex alignItems={'center'} gap={1}>
            <Image
              src={'https://itemdb.com.br/logo_icon.svg'}
              w={'25px'}
              h={'25px'}
              alt="itemdb logo"
            />
            <Text fontSize={'xs'} fontFamily={'Cocogoose'}>
              itemdb.com.br/restock
            </Text>
          </Flex>
        </Flex>
      </Flex>
    </Flex>
  );
};
