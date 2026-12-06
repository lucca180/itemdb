'use client';

import {
  Alert,
  Button,
  Center,
  CloseButton,
  Flex,
  IconButton,
  Link,
  NativeSelect,
  useDisclosure,
} from '@chakra-ui/react';
import { useSetAtom } from 'jotai';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { type ChangeEvent, useEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import { FaCog, FaShareAlt } from 'react-icons/fa';
import type { RestockSession } from '@types';
import { getFilterSelectValue, getPresetFilter, type PeriodFilter } from '@utils/restock';
import { restockShopInfo } from '@utils/utils';
import { updateRestockDashboardFilter } from './actions';
import { showRestockScriptCtaAtom } from './scriptState';
import type { RestockSummaryStats } from './types';

const ImportRestockModal = dynamic(() => import('@components/Modal/ImportRestock'), {
  ssr: false,
});

const RestockSummaryModal = dynamic(() => import('@components/Modal/RestockSummaryModal'), {
  ssr: false,
});

const DashboardOptionsModal = dynamic(() => import('@components/Modal/DashboardOptionsModal'), {
  ssr: false,
});

const MIN_SCRIPT_VERSION = 201;
const MAX_IMPORT_RETRIES = 10;

export type RestockDashboardToolbarProps = {
  filter: PeriodFilter;
  availableShopIds: number[];
  summaryStats: RestockSummaryStats | null;
};

export function RestockDashboardToolbar({
  filter,
  availableShopIds,
  summaryStats,
}: RestockDashboardToolbarProps) {
  const t = useTranslations();
  const formatter = useFormatter();
  const router = useRouter();
  const setShowScriptCTA = useSetAtom(showRestockScriptCtaAtom);

  const { open: isOpenOptions, onOpen: onOpenOptions, onClose: onCloseOptions } = useDisclosure();
  const { open: isSummaryOpen, onOpen: onSummaryOpen, onClose: onSummaryClose } = useDisclosure();
  const [openImport, setOpenImport] = useState(false);
  const [importCount, setImportCount] = useState<number | null>(null);
  const [noScript, setNoScript] = useState<'notFound' | 'outdated' | null>(null);
  const [filterError, setFilterError] = useState(false);

  const [isPending, startTransition] = useTransition();
  const [optimisticFilter, setOptimisticFilter] = useOptimistic(filter);

  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearImportRetryTimer = () => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  };

  const handleImport = (retry = 0) => {
    if (typeof window === 'undefined') return;
    clearImportRetryTimer();

    setImportCount(null);

    if (!window.itemdb_restock) {
      setNoScript('notFound');
      setImportCount(0);

      // the userscript may inject after hydration, so retry a few times before giving up
      if (retry < MAX_IMPORT_RETRIES) {
        retryTimerRef.current = setTimeout(() => {
          handleImport(retry + 1);
        }, 1000);
      } else {
        console.warn('itemdb_restock not found');
      }

      return;
    }

    setNoScript(null);

    const { current_sessions, unsync_sessions } = window.itemdb_restock.getSessions();
    const currentParsed: RestockSession[] = Object.values(current_sessions);
    const unsyncParsed: RestockSession[] = unsync_sessions;

    const versionCode =
      window.itemdb_restock.versionCode ?? window.itemdb_restock.scriptVersion ?? 0;

    let shouldShowCTA = true;

    if (versionCode < MIN_SCRIPT_VERSION) {
      console.warn('itemdb_restock version outdated');
      setNoScript('outdated');
      shouldShowCTA = false;
    }

    const validSessions = [...currentParsed, ...unsyncParsed].filter(
      (x) => x.clicks.length && Object.keys(x.items).length
    );

    setImportCount(validSessions.length);

    if (shouldShowCTA && !window.itemdb_script) {
      setShowScriptCTA(true);
    }
  };

  const handleClose = () => {
    handleImport();
    setOpenImport(false);
  };

  const refresh = () => {
    handleClose();
    startTransition(() => {
      router.refresh();
    });
  };

  const applyFilter = (nextFilter: PeriodFilter) => {
    setFilterError(false);
    startTransition(async () => {
      setOptimisticFilter(nextFilter);
      try {
        await updateRestockDashboardFilter(nextFilter);
      } catch (err) {
        console.error(err);
        setFilterError(true);
      }
    });
  };

  const handleSelectChange = (e: ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'timePeriod') {
      const presetFilter = getPresetFilter(value, optimisticFilter);
      applyFilter(
        presetFilter ?? {
          ...optimisticFilter,
          timePeriod: Number(value),
          timestamp: null,
          preset: null,
        }
      );
      return;
    }

    applyFilter({ ...optimisticFilter, [name]: value });
  };

  useEffect(() => {
    retryTimerRef.current = setTimeout(() => {
      handleImport();
    }, 2000);

    return () => {
      clearImportRetryTimer();
    };
  }, []);

  // Ensure the currently selected shop remains visible in the dropdown even if it has 0 sessions in the new period.
  const selectedShopNum =
    optimisticFilter.shops !== 'all' ? Number(optimisticFilter.shops) : Number.NaN;
  const shopOptions =
    Number.isFinite(selectedShopNum) && !availableShopIds.includes(selectedShopNum)
      ? [selectedShopNum, ...availableShopIds]
      : availableShopIds;

  return (
    <>
      {openImport && (
        <ImportRestockModal isOpen={openImport} onClose={handleClose} refresh={refresh} />
      )}
      {isOpenOptions && <DashboardOptionsModal isOpen={isOpenOptions} onClose={onCloseOptions} />}
      {summaryStats && isSummaryOpen && (
        <RestockSummaryModal
          filter={optimisticFilter}
          isOpen={isSummaryOpen}
          onClose={onSummaryClose}
          stats={summaryStats}
        />
      )}
      <Flex
        gap={2}
        alignItems="center"
        justifyContent={['center', 'center', 'flex-end']}
        my={2}
        flexWrap={'wrap'}
      >
        <Button
          size="sm"
          bg="blackAlpha.500"
          fontWeight={'400'}
          color="green.100"
          borderRadius={'3xl'}
          _hover={{ bg: 'blackAlpha.300' }}
          onClick={() => setOpenImport(true)}
          disabled={!importCount}
          loading={importCount === null}
        >
          {t('Restock.import-x-sessions', { x: importCount ?? -1 })}
        </Button>
        <NativeSelect.Root
          maxW="170px"
          variant="subtle"
          colorPalette="blackAlpha"
          bg="blackAlpha.500"
          color="green.100"
          size="sm"
          borderRadius={'3xl'}
          disabled={isPending}
          _hover={{ bg: 'blackAlpha.300' }}
          _focusVisible={{ bg: 'blackAlpha.300' }}
        >
          <NativeSelect.Field
            name="timePeriod"
            value={getFilterSelectValue(optimisticFilter)}
            onChange={handleSelectChange}
            css={{ option: { color: 'white' } }}
          >
            {optimisticFilter.timestamp && !optimisticFilter.preset && (
              <option value="customDate">{formatter.dateTime(optimisticFilter.timestamp)}</option>
            )}
            <option value="lastSession">{t('Restock.last-session')}</option>
            <option value="today">{t('General.today')}</option>
            <option value="yesterday">{t('General.yesterday')}</option>
            <option value={0.5}>{t('General.last-x-hours', { x: 12 })}</option>
            <option value={7}>{t('General.last-x-days', { x: 7 })}</option>
            <option value={30}>{t('General.last-x-days', { x: 30 })}</option>
            <option value={90}>{t('General.last-x-days', { x: 90 })}</option>
            <option value="halfPriceDay">{t('Restock.half-price-day')}</option>
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <NativeSelect.Root
          maxW="150px"
          variant="subtle"
          bg="blackAlpha.500"
          color="green.100"
          size="sm"
          borderRadius={'3xl'}
          disabled={isPending}
          _hover={{ bg: 'blackAlpha.300' }}
          _focusVisible={{ bg: 'blackAlpha.300' }}
        >
          <NativeSelect.Field
            name="shops"
            value={String(optimisticFilter.shops)}
            onChange={handleSelectChange}
            css={{ option: { color: 'white' } }}
          >
            <option value="all">{t('Restock.all-shops')}</option>
            {shopOptions.map((shopId) => (
              <option key={shopId} value={shopId}>
                {restockShopInfo[shopId]?.name ?? t('Restock.unknown-shop')}
              </option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <IconButton
          bg="blackAlpha.500"
          color="green.100"
          aria-label="Open Dashboard Options"
          onClick={onOpenOptions}
          size="sm"
        >
          <FaCog />
        </IconButton>
        {summaryStats && (
          <Button
            size="sm"
            bg="blackAlpha.500"
            fontWeight="500"
            color="green.100"
            borderRadius="3xl"
            _hover={{ bg: 'blackAlpha.300' }}
            onClick={onSummaryOpen}
          >
            <FaShareAlt /> {t('Restock.restock-summary')}
          </Button>
        )}
      </Flex>
      {noScript && (
        <Center flexFlow={'column'} my={3}>
          <Alert.Root
            status={noScript === 'outdated' ? 'warning' : 'error'}
            maxW="500px"
            variant="subtle"
            borderRadius={'md'}
            bg={'blackAlpha.500'}
          >
            <Alert.Indicator />
            <Alert.Content w="100%">
              <Alert.Description fontSize="sm">
                {t.rich(
                  noScript === 'outdated' ? 'Restock.outdated-script' : 'Restock.no-script-error',
                  {
                    Link: (chunk) => (
                      <Link
                        href="https://github.com/lucca180/itemdb/raw/main/userscripts/restockTracker.user.js"
                        color={noScript === 'outdated' ? 'yellow.100' : 'red.200'}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {chunk}
                      </Link>
                    ),
                    Help: (chunk) => (
                      <Link
                        href="/articles/help-my-scripts-are-not-working"
                        color="red.200"
                        target="_blank"
                      >
                        {chunk}
                      </Link>
                    ),
                  }
                )}
              </Alert.Description>
            </Alert.Content>
            <CloseButton
              alignSelf="flex-start"
              position="relative"
              right={0}
              top={-1}
              onClick={() => setNoScript(null)}
            />
          </Alert.Root>
        </Center>
      )}
      {isPending && (
        <Center flexFlow={'column'} my={3}>
          <Alert.Root
            status="info"
            maxW="500px"
            variant="subtle"
            borderRadius={'md'}
            bg={'blackAlpha.500'}
          >
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('Restock.loading-your-restock-sessions')}</Alert.Title>
            </Alert.Content>
          </Alert.Root>
        </Center>
      )}
      {filterError && !isPending && (
        <Center flexFlow={'column'} my={3}>
          <Alert.Root
            status="error"
            maxW="500px"
            variant="subtle"
            borderRadius={'md'}
            bg={'blackAlpha.500'}
          >
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description fontSize="sm">
                {t('Restock.something-went-wrong-while-loading-your-restock-sessions')}
                <br />
                {t('General.try-again-later')}
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        </Center>
      )}
    </>
  );
}
