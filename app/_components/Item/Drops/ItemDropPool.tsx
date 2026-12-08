'use client';

import { useMemo, useState } from 'react';
import { Flex, Text, Image, Badge, Center, Alert, Link, HStack, Button } from '@chakra-ui/react';
import ItemCardV2 from '@components/Items/v2/ItemCardV2';
import MainLink from '@components/Utils/MainLink';
import { showScriptCTA } from '@utils/scriptUtils';
import { capInfoIds, capsulesInfo } from '@utils/item/ncCapsulesInfo';
import type {
  HelpNeededLabels,
  PoolTextData,
} from '@app/_components/Item/Drops/buildItemDropsContentProps';
import type { ItemData, ItemDrop, ItemOpenable, ItemV2For, PrizePoolData } from '@types';

export const DROP_POOL_INITIAL_LIMIT = 60;

type ToggleLabels = {
  showMore: string;
  showLess: string;
};

type UnknownCategoryLabels = {
  categories: string;
  text: string;
};

type CatImageProps = {
  cat: string;
  item_iid: number;
  unknownLabels: UnknownCategoryLabels;
};

const CatImage = (props: CatImageProps) => {
  const { cat, item_iid, unknownLabels } = props;

  let url = '';

  if (cat === 'trinkets') url = `https://images.neopets.com/ncmall/buttons/bg_${cat}.png`;
  else if (['accessories', 'clothing'].includes(cat))
    url = `https://images.neopets.com/ncmall/buttons/${cat}.png`;

  if (cat.match(/cat\d+y\d+/gim)) {
    const [catId, catY] = cat.toLowerCase().split('y');
    url = `https://images.neopets.com/ncmall/buttons/altador_years_${catId}_y${catY}.png`;
  }

  if (url)
    return <Image h={'60px'} w={'269px'} objectFit="cover" src={url} alt={`${cat} image`} mb={3} />;

  if (capInfoIds.includes(item_iid)) {
    const info = capsulesInfo[item_iid];
    const catText = info[cat as `cat${number}`]?.text ?? cat;
    if (catText && catText !== 'unknown')
      return (
        <Badge as="h3" fontSize="lg" mb={3}>
          {catText}
        </Badge>
      );
  }

  if (cat === 'unknown')
    return (
      <>
        <Center>
          <Badge fontSize="md">{unknownLabels.categories}</Badge>
        </Center>
        <Text textAlign={'center'} my={3} fontSize="xs" color="gray.300">
          {unknownLabels.text}
        </Text>
      </>
    );

  return (
    <Badge as="h3" fontSize="md" mb={3}>
      Category {cat}
    </Badge>
  );
};

type DropPoolProps = {
  pool: PrizePoolData;
  itemOpenable: ItemOpenable;
  item: ItemData;
  dropMap: Map<number, ItemV2For<'card'>>;
  poolText: PoolTextData;
  unknownLabels: UnknownCategoryLabels;
  toggleLabels: ToggleLabels;
  hideOdds?: boolean;
};

export const DropPool = (props: DropPoolProps) => {
  const { pool, itemOpenable, item, dropMap, poolText, unknownLabels, toggleLabels } = props;
  const [showAll, setShowAll] = useState(false);

  const shouldHideOdds = props.hideOdds
    ? true
    : pool.openings < Math.max(pool.items.length * 2, 10);

  const isChoice = itemOpenable.isChoice;
  const itemDrops = itemOpenable.drops;

  const resolvedDrops = useMemo(() => {
    const entries: { drop: ItemDrop; dropItem: ItemV2For<'card'> }[] = [];

    for (const id of pool.items) {
      const drop = itemDrops[id];
      if (!drop) continue;
      const dropItem = dropMap.get(drop.item_iid);
      if (!dropItem) continue;
      entries.push({ drop, dropItem });
    }

    entries.sort((a, b) => b.drop.dropRate - a.drop.dropRate);
    return entries;
  }, [pool.items, itemDrops, dropMap]);

  const hasMore = resolvedDrops.length > DROP_POOL_INITIAL_LIMIT;
  const hiddenCount = resolvedDrops.length - DROP_POOL_INITIAL_LIMIT;
  const visibleDrops =
    hasMore && !showAll ? resolvedDrops.slice(0, DROP_POOL_INITIAL_LIMIT) : resolvedDrops;

  return (
    <Flex alignItems="center" key={pool.name} flexFlow="column" mb={3}>
      {isChoice && !pool.isLE && (
        <CatImage cat={pool.name} item_iid={item.internal_id} unknownLabels={unknownLabels} />
      )}
      {(pool.name === 'bonus' || pool.isLE) && poolText.alertDropText && (
        <Alert.Root status="success" variant="subtle" textAlign={'center'} mb={3}>
          <Alert.Content>
            <Text textAlign={'center'} fontSize="sm" flex="1">
              {poolText.alertDropText}
            </Text>
          </Alert.Content>
        </Alert.Root>
      )}
      {poolText.mainDropText && (
        <Text textAlign={'center'} fontSize="sm" flex="1" mb={3}>
          {poolText.mainDropText}
        </Text>
      )}
      <Flex gap={3} wrap="wrap" justifyContent="center">
        {visibleDrops.map(({ drop, dropItem }) => (
          <ItemCardV2
            uniqueID={`drop-${pool.name}`}
            key={`drop-${pool.name}-${dropItem.internal_id}`}
            item={dropItem}
            disablePrefetch
            small
            odds={!shouldHideOdds ? drop.dropRate : undefined}
            isLE={drop.isLE}
          />
        ))}
      </Flex>
      {hasMore && (
        <Button
          size="sm"
          mt={4}
          aria-expanded={showAll}
          onClick={() => setShowAll((current) => !current)}
          data-umami-event="item-drops"
          data-umami-event-label={showAll ? 'show-less' : 'show-more'}
        >
          {showAll ? toggleLabels.showLess : `${toggleLabels.showMore} (+${hiddenCount})`}
        </Button>
      )}
      {poolText.openingReports && (
        <Text textAlign={'center'} mt={4} fontSize="xs" color="gray.300">
          {poolText.openingReports}
        </Text>
      )}
    </Flex>
  );
};

type HelpNeededProps = {
  labels: HelpNeededLabels;
};

export const HelpNeeded = ({ labels }: HelpNeededProps) => {
  const shouldShow = showScriptCTA();

  if (!shouldShow || shouldShow === 'outdated') return null;

  return (
    <Flex
      bg="blackAlpha.600"
      p={2}
      borderRadius={'lg'}
      mb={3}
      flexFlow={'column'}
      alignItems={'center'}
      textAlign={'center'}
      gap={3}
    >
      <Text fontSize="md" color="white" fontWeight={'bold'}>
        {labels.title}
      </Text>
      <Text fontSize="sm" color="whiteAlpha.900" maxW="500px" css={{ textWrap: 'pretty' }}>
        {labels.text}
      </Text>
      <HStack mt={1}>
        <Button asChild size="sm">
          <Link
            href="https://github.com/lucca180/itemdb/raw/main/userscripts/itemDataExtractor.user.js"
            target="_blank"
            rel="noreferrer"
            data-umami-event="help-needed"
            data-umami-event-label="install"
          >
            {labels.installNow}
          </Link>
        </Button>
        <Button asChild size="sm">
          <MainLink href="/contribute" trackEvent="help-needed" trackEventLabel="learn-more">
            {labels.learnMore}
          </MainLink>
        </Button>
      </HStack>
    </Flex>
  );
};

export type { ToggleLabels, UnknownCategoryLabels };
