import { Box, Center, Flex, Heading, Image, Link, Text } from '@chakra-ui/react';
import NextImage from 'next/image';
import Banner from '@assets/hub/tvw-banner.png';
import UserListCard from '@components/UserLists/ListCard';
import type { UserList } from '@types';
import { hasOfficialName } from '@utils/list/officialTaxonomy';

/** Labels that split the page into groups; any other label leaves the list where it is. */
const GROUP_LABELS = ['Battle Pass', 'Games', 'Activities'];

type TheVoidWithinPageContentProps = {
  lists: UserList[];
};

export function TheVoidWithinPageContent({ lists }: TheVoidWithinPageContentProps) {
  const listGroups = lists.reduce((groups: Record<string, UserList[]>, list) => {
    const groupKey = GROUP_LABELS.find((label) => hasOfficialName(list, label)) ?? '';
    if (!groups[groupKey]) groups[groupKey] = [];
    groups[groupKey].push(list);
    return groups;
  }, {});

  return (
    <>
      <Box
        position="absolute"
        h="650px"
        left="0"
        width="100%"
        bgGradient="linear-gradient(to top,rgba(0,0,0,0) 0,rgba(112, 62, 215,.5) 70%)"
        zIndex={-1}
      />
      <Center position="relative" mt={3} mb={6}>
        <Link href="https://www.neopets.com/tvw/" target="_blank" rel="noreferrer">
          <Image
            as={NextImage}
            // @ts-expect-error chakra image props
            src={Banner}
            quality={100}
            alt="The Void Within Banner"
            borderRadius="md"
            boxShadow="lg"
          />
        </Link>
      </Center>
      <Center
        flexFlow="column"
        gap={5}
        css={{ 'h1, h2, h3, b': { textShadow: '0 0 10px #f3a4ff' } }}
      >
        <Flex flexFlow="column" textAlign="center" gap={2} mb={5}>
          <Heading color="whiteAlpha.900">The Void Within</Heading>
          <Text fontSize="md" color="whiteAlpha.800" maxW="1000px">
            Nyx and the Gang are back into Neopia’s epic struggle against the immutable, grey, and
            shadowy shades threatening to overtake the planet in <b>The Void Within</b> Neopets
            Plot!
          </Text>
        </Flex>
        <Center flexFlow="column" gap={1}>
          <Heading as="h2" size="lg" color="whiteAlpha.900">
            Official Lists
          </Heading>
          <Text fontSize="sm" color="whiteAlpha.800" maxW="1000px">
            With itemdb you can find the best prizes and guides to help you get the best items from
            The Void Within plot
          </Text>
        </Center>
        {Object.keys(listGroups)
          .sort()
          .map((groupKey) => (
            <Center flexFlow="column" gap={1} key={groupKey} w="100%">
              {groupKey && (
                <Heading as="h3" size="md" color="whiteAlpha.900" mb={3} mt={5}>
                  {groupKey}
                </Heading>
              )}
              <Flex gap={3} flexWrap="wrap" justifyContent="center">
                {listGroups[groupKey].map((list) => (
                  <UserListCard key={list.slug} list={list} />
                ))}
              </Flex>
            </Center>
          ))}
      </Center>
    </>
  );
}
