import { Suspense } from 'react';
import { cacheLife, cacheTag } from 'next/cache';
import { HOME_TAG_DRIVEN_LIFE } from '@app/_components/Home/homeCacheLife';
import NextImage from 'next/image';
import { Box, Flex, Text } from '@chakra-ui/react';
import { getTranslations } from 'next-intl/server';
import { getNewItemsInfo } from '@pages/api/v1/beta/new-items';
import { HorizontalHomeCard } from '@components/Card/HorizontalHomeCard';

async function getCachedNewItemsCount() {
  'use cache';
  cacheTag('home-new-item-count');
  cacheLife(HOME_TAG_DRIVEN_LIFE);
  return getNewItemsInfo(7).catch(() => null);
}

export function NewItemsCountSection() {
  return (
    <Suspense fallback={null}>
      <NewItemsCountSectionContent />
    </Suspense>
  );
}

async function NewItemsCountSectionContent() {
  const t = await getTranslations();
  const newItemCount = await getCachedNewItemsCount();

  if (!newItemCount) return null;

  return (
    <Flex gap={4} flexWrap="wrap" flexFlow={{ base: 'column', lg: 'row' }}>
      <HorizontalHomeCard
        color="#B794F4"
        bgOpacity="0.75"
        innerStyle={{ border: 0, py: 2 }}
        style={{ flex: '1' }}
      >
        <Flex alignItems="center">
          <NextImage
            src={
              newItemCount.paidItems > newItemCount.freeItems * 2
                ? 'https://images.neopets.com/caption/sm_caption_1100.gif'
                : 'https://images.neopets.com/nt/ntimages/332_nc_mall.gif'
            }
            alt=""
            width={100}
            height={100}
            quality={90}
            style={{ borderRadius: '0.375rem' }}
          />
          <Flex direction="column" ml={3}>
            <Text fontSize="lg" fontWeight="bold">
              {t.rich('HomePage.new-paid-items', {
                Highlight: (chunks) => (
                  <Box as="span" color="purple.700" bg="purple.200" px={1} borderRadius="md">
                    {chunks}
                  </Box>
                ),
                days: 7,
              })}
            </Text>
            <Text fontSize="4xl" fontWeight="bold">
              {newItemCount.paidItems}
            </Text>
            <Text fontSize="xs" color="whiteAlpha.700">
              {t('HomePage.new-paid-items-text')}
            </Text>
          </Flex>
        </Flex>
      </HorizontalHomeCard>
      <HorizontalHomeCard
        color="#F6AD55"
        bgOpacity="0.75"
        innerStyle={{ border: 0, py: 2 }}
        style={{ flex: '1' }}
      >
        <Flex alignItems="center">
          <NextImage
            src="https://images.neopets.com/nt/ntimages/475_money_tree.gif"
            alt=""
            width={100}
            height={100}
            quality={80}
            style={{ borderRadius: '0.375rem' }}
          />
          <Flex direction="column" ml={3}>
            <Text fontSize="lg" fontWeight="bold">
              {t.rich('HomePage.new-free-items', {
                Highlight: (chunks) => (
                  <Box as="span" color="#8b3003" bg="orange.100" px={1} borderRadius="md">
                    {chunks}
                  </Box>
                ),
                days: 7,
              })}
            </Text>
            <Text fontSize="4xl" fontWeight="bold">
              {newItemCount.freeItems}
            </Text>
            <Text fontSize="xs" color="whiteAlpha.800">
              {t('HomePage.new-free-items-text')}
            </Text>
          </Flex>
        </Flex>
      </HorizontalHomeCard>
    </Flex>
  );
}
