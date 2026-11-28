'use client';

import { Box, chakra, Collapsible, Flex, Icon, Text } from '@chakra-ui/react';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { MdKeyboardArrowDown } from 'react-icons/md';
import Image from '@components/Utils/Image';
import type { ListAvatar } from '@types';

const Markdown = dynamic(() => import('@components/Utils/Markdown'), { ssr: false });

const AVATAR_SIZE = 36;

type Props = {
  avatars: ListAvatar[];
};

/** Avatars linked to an official list: tiles that expand into how to get the avatar */
export function ListAvatarsCard({ avatars }: Props) {
  // the last chosen avatar stays selected while the solution collapses
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);

  const toggle = (index: number) => {
    if (open && selected === index) return setOpen(false);
    setSelected(index);
    setOpen(true);
  };

  return (
    <Flex
      // too cluttered on mobile
      display={{ base: 'none', md: 'flex' }}
      flexDir="column"
      justifyContent="center"
      p={2}
      border="1px solid"
      borderColor="whiteAlpha.200"
      borderRadius="lg"
      bg="whiteAlpha.100"
    >
      <Flex gap={2} flexWrap="wrap" justifyContent={{ base: 'center', md: 'flex-start' }}>
        {avatars.map((avy, i) => {
          const isOpen = open && selected === i;
          return (
            <chakra.button
              key={avy.name}
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggle(i)}
              data-umami-event="list-avatar"
              display="flex"
              alignItems="center"
              gap={1.5}
              p={1}
              pr={2}
              maxW="full"
              borderRadius="md"
              bg={isOpen ? 'whiteAlpha.200' : 'blackAlpha.300'}
              border="1px solid"
              borderColor={isOpen ? 'whiteAlpha.400' : 'whiteAlpha.100'}
              cursor="pointer"
              transition="background 0.15s"
              _hover={{ bg: 'whiteAlpha.200' }}
            >
              <Image
                src={avy.img}
                alt={avy.name}
                width={AVATAR_SIZE}
                height={AVATAR_SIZE}
                flex="0 0 auto"
                unoptimized
              />
              <Text fontSize="xs" fontWeight="semibold" lineClamp={1} textAlign="left">
                {avy.name}
              </Text>
              <Icon
                as={MdKeyboardArrowDown}
                color="whiteAlpha.700"
                transition="transform 0.15s"
                transform={isOpen ? 'rotate(180deg)' : undefined}
                flex="0 0 auto"
              />
            </chakra.button>
          );
        })}
      </Flex>
      <Collapsible.Root open={open}>
        <Collapsible.Content>
          {avatars[selected] && (
            <Box
              // wraps inside the tiles' width instead of widening the header column
              w={0}
              minW="full"
              mt={2}
              px={1}
              fontSize="xs"
              color="whiteAlpha.800"
              textAlign={{ base: 'center', md: 'left' }}
              css={{ '& a': { color: 'whiteAlpha.900', textDecoration: 'underline' } }}
            >
              <Markdown skipParagraph>{avatars[selected].solution}</Markdown>
            </Box>
          )}
        </Collapsible.Content>
      </Collapsible.Root>
    </Flex>
  );
}
