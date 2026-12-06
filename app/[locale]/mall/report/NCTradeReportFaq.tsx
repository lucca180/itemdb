import { Flex, Heading, Link, Text } from '@chakra-ui/react';
import { getTranslations } from 'next-intl/server';
import MainLink from '@components/Utils/MainLink';

export async function NCTradeReportFaq() {
  const t = await getTranslations();

  return (
    <Flex
      as="section"
      flexFlow="column"
      gap={4}
      p={{ base: 4, md: 5 }}
      borderRadius="xl"
      bg="blackAlpha.300"
      borderWidth="1px"
      borderColor="whiteAlpha.150"
      w="100%"
      maxW="900px"
      mx="auto"
      css={{ '& a': { color: 'yellow.300' }, b: { color: 'orange.200' } }}
    >
      <Heading as="h3" size="md">
        {t('Owls.faq-1')}
      </Heading>
      <Text fontSize="sm" color="gray.300">
        {t.rich('Owls.faq-2', {
          b: (chunk) => <b>{chunk}</b>,
          Link: (chunk) => (
            <Link href="https://www.neopets.com/~Personalvalues" target="_blank" rel="noreferrer">
              {chunk}
            </Link>
          ),
        })}
      </Text>

      <Heading as="h3" size="md" mt={3}>
        {t('Owls.faq-3')}
      </Heading>
      <Text fontSize="sm" color="gray.300">
        {t.rich('Owls.faq-5', {
          br: () => <br />,
          b: (chunk) => <b>{chunk}</b>,
          DTI: (chunk) => (
            <Link href="https://impress.openneo.net/" target="_blank" rel="noreferrer">
              {chunk}
            </Link>
          ),
          Eya: (chunk) => (
            <Link href="https://www.neopets.com/~Eya" target="_blank" rel="noreferrer">
              {chunk}
            </Link>
          ),
        })}
      </Text>
      <Text fontSize="sm" color="gray.400">
        {t('Owls.faq-4')}
      </Text>

      <Heading as="h3" size="md" mt={3}>
        {t('Owls.faq-6')}
      </Heading>
      <Text fontSize="sm" color="gray.300">
        {t.rich('Owls.faq-7', {
          Link: (chunk) => <MainLink href="/articles/lebron">{chunk}</MainLink>,
        })}
      </Text>
    </Flex>
  );
}
