'use client';

import { Box, Flex, Text, type FlexProps } from '@chakra-ui/react';
import { LuInfo } from 'react-icons/lu';
import type { ListContext } from '@types';
import { ListContextPopover } from '@components/UserLists/Contexts/ListContextPopover';

function FooterButton({
  contexts,
  listColor,
  ...rest
}: { contexts: ListContext[]; listColor: string | null } & Omit<FlexProps, 'style'>) {
  const extra = contexts.length - 1;

  return (
    <Flex
      as="button"
      // pinned to the bottom of the card when a taller sibling stretches the row
      mt="auto"
      mx={-3}
      mb={-2}
      px={3}
      py={1}
      gap={1}
      alignItems="center"
      justifyContent="center"
      alignSelf="stretch"
      borderBottomRadius="md"
      fontSize="xs"
      fontWeight="bold"
      color="white"
      cursor="help"
      _hover={{ filter: 'brightness(1.15)' }}
      style={{ background: `color-mix(in srgb, ${listColor || '#4A5568'} 60%, black)` }}
      {...rest}
    >
      <Text as="span" truncate>
        {contexts[0].badgeText}
      </Text>
      {extra > 0 && (
        <Text as="span" flex="0 0 auto" opacity={0.75}>
          +{extra}
        </Text>
      )}
      <Box flex="0 0 auto" display="flex">
        <LuInfo size={12} strokeWidth={2.75} />
      </Box>
    </Flex>
  );
}

/** Footer of the official list card on the item page, in the list's own color. */
export function ListContextFooter({
  contexts,
  listColor,
}: {
  contexts: ListContext[];
  listColor: string | null;
}) {
  if (!contexts.length) return null;

  return (
    <ListContextPopover contexts={contexts} trackAs="item-footer">
      <FooterButton contexts={contexts} listColor={listColor} />
    </ListContextPopover>
  );
}
