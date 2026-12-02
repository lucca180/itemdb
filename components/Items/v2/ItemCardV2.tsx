'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Box, Link, Skeleton, Text, useMediaQuery } from '@chakra-ui/react';
import type { ItemV2For } from '@types';
import MainLink from '@components/Utils/MainLink';
import { colorHexWithAlpha, getRestockProfitV2, rarityToCCPointsV2 } from '@utils/item/v2';
import { ItemCardBadgeV2 } from '@components/Items/v2/ItemCardBadgeV2';
import { ItemImageV2 } from '@components/Items/v2/ItemImageV2';
import { CtxTrigger } from '@components/Menus/ItemCtxTrigger';
import { useClientNow } from '@utils/useClientNow';

const ItemCtxMenuV2 = dynamic(() => import('@components/Menus/ItemCtxMenuV2'), { ssr: false });
// Outside the component: an import() inside it makes the React Compiler skip the whole card.
const preloadItemCtxMenu = () => void import('@components/Menus/ItemCtxMenuV2');

export type ItemCardV2Props = {
  item?: ItemV2For<'card'>;
  isLoading?: boolean;
  selected?: boolean;
  disableLink?: boolean;
  capValue?: number | null;
  quantity?: number;
  /** Gets the card's item, so a parent can pass one stable callback to every card. */
  onSelect?: (item: ItemV2For<'card'>) => void;
  onListAction?: (item: ItemV2For<'card'>, action: 'move' | 'delete') => unknown;
  style?: React.CSSProperties;
  small?: boolean;
  odds?: number;
  isLE?: boolean;
  sortType?: string;
  disablePrefetch?: boolean;
  highlight?: boolean;
  utm_content?: string;
  uniqueID: string;
  /**
   * Rendered over the card's top-right corner, outside the item link (so it can hold its own
   * buttons). The element positions itself, e.g. `ListContextCorner`.
   */
  corner?: React.ReactNode;
};

const ItemCardV2 = (props: ItemCardV2Props) => {
  const {
    item,
    isLoading,
    selected,
    disableLink,
    quantity,
    small,
    onSelect,
    onListAction,
    sortType,
    disablePrefetch,
    highlight,
    utm_content,
    uniqueID,
  } = props;
  const [isMobile] = useMediaQuery(['(hover: none)'], { fallback: [false] });
  const [isContextMenuLoaded, setIsContextMenuLoaded] = useState(false);
  // Not live: the restock profit only changes with the NST day, so the cards don't need to
  // re-render on every minute tick.
  const now = useClientNow({ live: false });

  if (!item || isLoading) {
    return (
      <Box
        as="a"
        _hover={{ textDecoration: 'none' }}
        pointerEvents="none"
        style={{ ...props.style }}
      >
        <Box
          w={{ base: 100, md: small ? 100 : 150 }}
          py={{ base: 2, md: small ? 2 : 4 }}
          px={2}
          bg="gray.700"
          h="100%"
          borderRadius="md"
          display="flex"
          flexFlow="column"
          justifyContent="center"
          alignItems="center"
          boxShadow={'inset'}
          textAlign="center"
          cursor="pointer"
          flex="1 1 auto"
        >
          <Skeleton w="80px" h="80px" bg="whiteAlpha.300" />
          <Skeleton w="80px" h="12px" mt={2} bg="whiteAlpha.300" />
        </Box>
      </Box>
    );
  }

  // Restock prices depend on the NST day, so compute only once the client clock is available.
  const profit = now !== null ? getRestockProfitV2(item, false, now) : null;
  const colorWash = colorHexWithAlpha(item.colorHex ?? '#4A5568');
  const npValue = item.price?.type === 'np' ? item.price.value : null;
  const ccPoints = rarityToCCPointsV2(item);
  const menuId = item.internal_id.toString() + '-' + uniqueID;

  const handleSelect = onSelect ? () => onSelect(item) : undefined;

  const loadContextMenu = () => {
    if (!isMobile) {
      preloadItemCtxMenu();
      setIsContextMenuLoaded(true);
    }
  };
  const loadContextMenuOnRightClick = (event: React.MouseEvent) => {
    if (event.button === 2) loadContextMenu();
  };

  const content = (
    <Box
      w={{ base: 100, md: small ? 100 : 150 }}
      py={{ base: 2, md: small ? 2 : 4 }}
      px={1}
      bg="gray.700"
      bgGradient={`linear-gradient(to top, transparent 0, ${colorWash} 35%)`}
      h="100%"
      borderRadius="md"
      display="flex"
      flexFlow="column"
      justifyContent="center"
      alignItems="center"
      boxShadow={
        selected
          ? 'none'
          : '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);'
      }
      outline={selected ? '3px solid rgba(66, 153, 225, 0.6)' : undefined}
      filter={highlight ? 'drop-shadow(0px 0px 5px #f0f03d)' : undefined}
      textAlign="center"
      cursor="pointer"
      textDecoration="none"
      gap={2}
      flex="1 1 auto"
    >
      <ItemImageV2 item={item} />
      <Text fontSize={{ base: 'xs', md: small ? 'xs' : 'sm' }}>{item.name}</Text>

      <ItemCardBadgeV2
        item={item}
        capValue={props.capValue}
        odds={props.odds}
        isLE={props.isLE}
        sortType={sortType}
        profit={profit}
      />

      {(quantity ?? 0) > 1 && (
        <Text fontSize={'xs'} fontWeight="bold">
          {quantity}x
        </Text>
      )}

      {['faerieFest', 'item_id', 'rarity', 'quantity', 'price_qty'].includes(sortType ?? '') && (
        <Text fontSize={'xs'} fontWeight="bold">
          {sortType === 'rarity' && item.rarity && `r${item.rarity}`}
          {sortType === 'item_id' && item.item_id && `#${item.item_id}`}
          {['quantity', 'price_qty'].includes(sortType ?? '') &&
            npValue &&
            (quantity ?? 0) > 1 &&
            `${(npValue * (quantity ?? 1)).toLocaleString()} NP Total`}
          {sortType === 'faerieFest' && !!ccPoints && `${ccPoints} point${ccPoints > 1 ? 's' : ''}`}
        </Text>
      )}
    </Box>
  );

  const card = (
    <>
      {isContextMenuLoaded && (
        <ItemCtxMenuV2
          menuId={menuId}
          item={item}
          onSelect={handleSelect}
          onListAction={onListAction}
        />
      )}
      <CtxTrigger
        id={menuId}
        //@ts-ignore
        disableWhileShiftPressed
        disable={isMobile ? true : undefined}
        style={{ ...props.style, display: 'flex', alignSelf: 'stretch' }}
        attributes={{
          onPointerEnter: loadContextMenu,
          onFocus: loadContextMenu,
          onMouseDownCapture: loadContextMenuOnRightClick,
          onContextMenuCapture: loadContextMenu,
        }}
      >
        {disableLink ? (
          <Box
            _hover={{ textDecoration: 'none' }}
            style={{ display: 'flex', height: '100%', width: '100%' }}
          >
            {content}
          </Box>
        ) : (
          <Link asChild _hover={{ textDecoration: 'none' }} outline={'none'}>
            <MainLink
              viaNextLink
              prefetch={disablePrefetch !== false ? false : 'auto'}
              trackEvent={utm_content || undefined}
              trackEventLabel={item.slug || undefined}
              href={'/item/' + (item.slug ?? item.internal_id)}
              style={{ display: 'flex', height: '100%', width: '100%' }}
            >
              {content}
            </MainLink>
          </Link>
        )}
      </CtxTrigger>
    </>
  );

  if (!props.corner) return card;

  return (
    // h=100%: same height as the cards around it (they fill their wrapper through the link)
    <Box position="relative" display="flex" alignSelf="stretch" h="100%">
      {card}
      {props.corner}
    </Box>
  );
};

export default React.memo(ItemCardV2);
