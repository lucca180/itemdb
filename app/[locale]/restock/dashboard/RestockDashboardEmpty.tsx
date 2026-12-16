import { Alert, Center, Heading, Link, List, Separator, Text } from '@chakra-ui/react';
import { getTranslations } from 'next-intl/server';
import MainLink from '@components/Utils/MainLink';
import type { PeriodFilter } from '@utils/restock';
import { restockShopInfo } from '@utils/utils';
import {
  RestockDashboardSignInButton,
  RestockShowAllShopsButton,
} from './RestockDashboardClientBits';

export type RestockDashboardEmptyProps = {
  isLoggedIn: boolean;
  hasNoSessionsInPeriod?: boolean;
  filter?: PeriodFilter;
};

export async function RestockDashboardEmpty({
  isLoggedIn,
  hasNoSessionsInPeriod = false,
  filter,
}: RestockDashboardEmptyProps) {
  const t = await getTranslations();
  const hasShopFilter = !!filter && filter.shops !== 'all';

  return (
    <>
      <Center flexFlow={'column'} gap={2}>
        <Heading as="h1" size="lg">
          {t('Restock.itemdbs-restock-dashboard')}
        </Heading>
        <Text>{t('Restock.text-1')}</Text>
      </Center>
      <Separator my={6} />

      {hasNoSessionsInPeriod && (
        <Center flexFlow={'column'} my={3}>
          <Alert.Root
            status="warning"
            maxW="500px"
            variant="subtle"
            borderRadius={'md'}
            bg={'blackAlpha.500'}
          >
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description fontSize="sm">
                {hasShopFilter ? (
                  t.rich('Restock.no-sessions-for-shop-in-this-period', {
                    b: (chunk) => <b>{chunk}</b>,
                    shop: restockShopInfo[filter.shops]?.name ?? t('Restock.unknown-shop'),
                  })
                ) : (
                  <>
                    {t('Restock.you-have-no-restock-sessions-for-the-selected-period')}
                    <br />
                    {t('Restock.try-another-period-or-import-your-sessions')}
                  </>
                )}
              </Alert.Description>
              {hasShopFilter && <RestockShowAllShopsButton filter={filter} />}
            </Alert.Content>
          </Alert.Root>
        </Center>
      )}

      <Heading size="md">{t('Restock.how-to-use')}</Heading>
      <Alert.Root
        status="warning"
        borderRadius={'md'}
        maxW="750px"
        my={4}
        fontSize="sm"
        css={{ '& a': { color: 'yellow.200' } }}
        bg={'blackAlpha.500'}
      >
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Manifest V3</Alert.Title>
          <Alert.Description>
            {t.rich('Feedback.manifest-v3-text', {
              Link: (chunk) => (
                <Link
                  href="/articles/help-my-scripts-are-not-working"
                  target="_blank"
                  rel="noreferrer"
                >
                  {chunk}
                </Link>
              ),
            })}
          </Alert.Description>
        </Alert.Content>
      </Alert.Root>

      <List.Root
        as="ul"
        listStyle="revert"
        mt={3}
        pl={3}
        css={{ '& a': { color: 'green.200' }, b: { color: 'green.200' } }}
        gap={2}
      >
        {!isLoggedIn && (
          <List.Item>
            <Text>
              {t.rich('Restock.text-2', {
                Link: (chunk) => (
                  <RestockDashboardSignInButton>{chunk}</RestockDashboardSignInButton>
                ),
              })}
            </Text>
          </List.Item>
        )}
        <List.Item>
          {t.rich('Restock.text-3', {
            Link: (chunk) => (
              <Link href="https://www.tampermonkey.net/" target="_blank" rel="noreferrer">
                {chunk}
              </Link>
            ),
          })}
        </List.Item>
        <List.Item>
          <Text>
            {t.rich('Restock.text-4', {
              Link: (chunk) => (
                <Link
                  href="https://github.com/lucca180/itemdb/raw/main/userscripts/restockTracker.user.js"
                  target="_blank"
                  rel="noreferrer"
                >
                  {chunk}
                </Link>
              ),
            })}
          </Text>
          <Text fontSize="sm" color="gray.400">
            {t('Restock.text-5')}
            <br />
            {t('Restock.text-6')}{' '}
          </Text>
        </List.Item>
        <List.Item>
          <Text>
            {t.rich('Restock.text-7', {
              Link: (chunk) => (
                <Link
                  href="https://github.com/lucca180/itemdb/raw/main/userscripts/itemDataExtractor.user.js"
                  target="_blank"
                  rel="noreferrer"
                >
                  {chunk}
                </Link>
              ),
            })}
          </Text>
          <Text fontSize="sm" color="gray.400">
            {t.rich('Restock.text-8', {
              Link: (chunk) => (
                <Link asChild>
                  <MainLink href="/contribute" prefetch={false}>
                    {chunk}
                  </MainLink>
                </Link>
              ),
            })}
          </Text>
        </List.Item>
        <List.Item>
          <Text>{t('Restock.go-restock')} </Text>
          <Text fontSize="sm" color="gray.400">
            {t.rich('Restock.text-9', {
              Link: (chunk) => (
                <Link asChild>
                  <MainLink href="/restock" prefetch={false}>
                    {chunk}
                  </MainLink>
                </Link>
              ),
            })}
          </Text>
        </List.Item>
        <List.Item>
          <Text>
            {t.rich('Restock.text-10', {
              b: (chunk) => <b>{chunk}</b>,
            })}
          </Text>
          <Text fontSize="sm" color="gray.400">
            {t('Restock.text-11')}
          </Text>
        </List.Item>
      </List.Root>
    </>
  );
}
