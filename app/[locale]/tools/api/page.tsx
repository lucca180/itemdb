import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Box, Flex, Heading, Link, Text } from '@chakra-ui/react';
import HeaderCard from '@components/Card/HeaderCard';
import AppServerLayoutSkeleton from '@components/Layout/AppServerLayoutSkeleton';
import { SetMainColor } from '@components/Layout/SetMainColor';
import MainLink from '@components/Utils/MainLink';
import { getStaticAppMetadata } from '@app/utils/appPage';
import { MAX_API_KEYS } from '@services/ApiKeyService';
import { routing } from '@utils/locales';
import { buildApiKeysPageProps } from './buildApiKeysPageProps';
import {
  ApiKeyActions,
  ApiKeysProvider,
  CreateApiKeyForm,
  RevealedApiKeyField,
} from './ApiKeysClient';

const mainColor = '#c853ffc7';

type ApiKeysPageRouteProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  return await getStaticAppMetadata({
    title: 'API Keys',
    pathname: '/tools/api',
    noindex: true,
  });
}

export default function ApiKeysPage({ params }: ApiKeysPageRouteProps) {
  return (
    <Suspense fallback={<AppServerLayoutSkeleton />}>
      <ApiKeysPageContent params={params} />
    </Suspense>
  );
}

async function ApiKeysPageContent({ params }: ApiKeysPageRouteProps) {
  const { locale } = await params;
  const { apiKeys, activeKeysCount, canCreateKeys } = await buildApiKeysPageProps(locale);
  const isCreateDisabled = !canCreateKeys || apiKeys.length >= MAX_API_KEYS;

  return (
    <>
      <SetMainColor color={mainColor} />
      <HeaderCard
        image={{
          src: 'https://images.neopets.com/nt/ntimages/147_grundo_programmer.gif',
          alt: 'grundo programmer thumbnail',
        }}
        color="#c853ff"
      >
        <Heading as="h1" size="lg">
          API Keys
        </Heading>
        <Text fontSize={{ base: 'sm', md: undefined }}>Create and manage your itemdb API Keys</Text>
      </HeaderCard>
      <ApiKeysProvider
        initialKeysCount={apiKeys.length}
        initialActiveKeysCount={activeKeysCount}
        canCreateKeys={canCreateKeys}
      >
        <Flex
          flexFlow={{ base: 'column-reverse', md: 'row' }}
          justifyContent="space-between"
          w="100%"
          gap={8}
        >
          <Flex
            flex={1}
            flexFlow="column"
            gap={4}
            bg="blackAlpha.400"
            p={4}
            borderRadius="md"
            maxW="700px"
          >
            <Heading size="md">
              Your API Keys ({apiKeys.length}/{MAX_API_KEYS})
            </Heading>
            {apiKeys.length === 0 && (
              <Text fontSize="sm">You don&apos;t have any API keys yet</Text>
            )}

            {apiKeys.map((apiKey) => (
              <Box key={apiKey.key_id} p={3} bg="blackAlpha.300" borderRadius="md">
                <Flex justifyContent="space-between" alignItems="center">
                  <Flex
                    flexFlow="column"
                    alignItems="flex-start"
                    gap={1}
                    opacity={!apiKey.active ? '0.7' : '1'}
                  >
                    {!apiKey.active && (
                      <Text fontSize="xs" color="red.400">
                        This key is inactive and will be removed from the system after 24 hours
                      </Text>
                    )}
                    <Text fontWeight="bold">{apiKey.name}</Text>
                    <Text fontSize="sm">{apiKey.description}</Text>
                    {apiKey.active && <RevealedApiKeyField keyId={apiKey.key_id} />}
                    <Text fontSize="xs" color="gray.400">
                      Created At: {apiKey.createdAtFormatted} | Limit:{' '}
                      {apiKey.limit === -1 ? 'Unlimited' : apiKey.limit} data points
                    </Text>
                  </Flex>
                </Flex>
                {apiKey.active && <ApiKeyActions keyId={apiKey.key_id} />}
              </Box>
            ))}
          </Flex>
          <Flex
            flex={1}
            flexFlow="column"
            gap={4}
            bg="blackAlpha.400"
            p={4}
            borderRadius="md"
            maxW="700px"
          >
            <Heading size="md">Create New Key</Heading>
            <Text fontSize="sm">
              You can have up to {MAX_API_KEYS} API Keys at a time. Deleting a key still counts
              towards your limit for 24 hours.
            </Text>
            {!canCreateKeys && (
              <Text fontSize="sm" color="orange.300">
                Your account must be at least 7 days old to create API keys.
              </Text>
            )}
            <CreateApiKeyForm disabled={isCreateDisabled} />
            <Text fontSize="xs" color="whiteAlpha.500" textAlign="center">
              By creating an API key, you agree to use our resources responsibly and follow our{' '}
              <Link asChild color="purple.400">
                <MainLink href="/terms" trackEvent="api-keys-link" trackEventLabel="terms">
                  Terms of Use
                </MainLink>
              </Link>{' '}
              and{' '}
              <Link
                href="https://docs.itemdb.com.br/#general-rules"
                color="purple.400"
                target="_blank"
                rel="noreferrer"
                data-umami-event="api-keys-link"
                data-umami-event-label="rules"
              >
                Rules
              </Link>
              <br />
              We reserve the right to revoke API keys and ban users that are found to be in
              violation of our policies or are causing harm to our services.
            </Text>
          </Flex>
        </Flex>
      </ApiKeysProvider>
    </>
  );
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
