import type { ReactNode } from 'react';
import { Box, Flex, Text } from '@chakra-ui/react';
import type { ItemData } from '@types';

type ItemStatusNoticeProps = {
  item: Pick<ItemData, 'color'>;
  icon: ReactNode;
  title: string;
  description: string;
};

/** Shared centered icon + text body for `unreleased` and `no trade` price / NC trade cards. */
export function ItemStatusNotice({ item, icon, title, description }: ItemStatusNoticeProps) {
  const [r, g, b] = item.color.rgb;

  return (
    <Flex direction="column" alignItems="center" textAlign="center" gap={2.5} py={3} px={3}>
      <Flex
        alignItems="center"
        justifyContent="center"
        boxSize="48px"
        borderRadius="full"
        bg={`rgba(${r}, ${g}, ${b}, .35)`}
        borderWidth="1px"
        borderColor="whiteAlpha.300"
        color="whiteAlpha.900"
      >
        {icon}
      </Flex>

      <Box maxW="440px">
        <Text fontSize="md" fontWeight="bold">
          {title}
        </Text>
        <Text fontSize="sm" color="whiteAlpha.800" mt={0.5} textWrap="balance" lineHeight="1.45">
          {description}
        </Text>
      </Box>
    </Flex>
  );
}

export default ItemStatusNotice;
