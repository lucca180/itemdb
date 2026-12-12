'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import axios from 'axios';
import { format } from 'date-fns';
import { UTCDate } from '@date-fns/utc';
import {
  Badge,
  Box,
  Button,
  Center,
  Flex,
  Grid,
  Heading,
  IconButton,
  Image,
  Input,
  Link,
  Separator,
  Skeleton,
  Text,
  Textarea,
} from '@chakra-ui/react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  BsArrowClockwise,
  BsArrowLeftRight,
  BsBoxArrowInRight,
  BsCalendar3,
  BsCheckCircleFill,
  BsCloudCheck,
  BsDash,
  BsExclamationTriangleFill,
  BsInfoCircle,
  BsPencilSquare,
  BsPlus,
  BsSendFill,
  BsTrash3,
} from 'react-icons/bs';
import { useAuth } from '@utils/auth';
import { trackEventWhenReady } from '@utils/umami';
import MainLink from '@components/Utils/MainLink';
import { NCTradeHistoryCard } from '@app/_components/Item/NCTrade/NCTradeHistoryCard';
import { tradeReportToLebronTrade } from '@utils/item/ncTrades';
import type { ItemData, LebronTrade, User } from '@types';
import { NCItemSearch } from './NCItemSearch';
import {
  createReportItemFromSearch,
  createReportItemFromStaple,
  formatLebronSide,
  getBalanceStatus,
  getItemPVSuggestions,
  getPVErrorCode,
  getTodayDateString,
  getYesterdayDateString,
  isValidPV,
  loadFailedReports,
  loadSavedDraft,
  NC_STAPLES,
  NC_TRADE_NOTES_MAX_LENGTH,
  NC_TRADE_SIDE_MAX_LENGTH,
  nextReportItemId,
  saveDraftToStorage,
  saveFailedReports,
  summarizeSideCaps,
  toApiTradePayload,
  upsertReportItem,
  type FailedTradeRecord,
  type ReportTradeItem,
  type SavedDraft,
  type StaplePreset,
  type StoredItemRef,
  type TradeSide,
} from './ncTradeReportUtils';

type NCTradeReportWorkbenchProps = {
  initialUser: User | null;
  stapleItems?: Record<string, StoredItemRef>;
};

type DateMode = 'today' | 'yesterday' | 'custom';

type ItemAddSource = 'search' | 'free-text' | 'staple';

const emptySubscribe = () => () => {};

// Umami funnel: never send item names, notes or PV values typed by the user
const trackReportEvent = (event: string, data?: Record<string, string | number | boolean>) => {
  window.umami?.track(event, data);
};

const getSubmitErrorCode = (error: unknown) => {
  if (!axios.isAxiosError(error)) return 'unknown';
  return String(error.response?.status ?? 'network');
};

type LebronError = {
  code: 'items-not-found' | 'lebron-invalid-input' | 'lebron-server-error';
  items: string | null;
  message: string | null;
};

const LEBRON_ERROR_CODES = new Set<string>([
  'items-not-found',
  'lebron-invalid-input',
  'lebron-server-error',
]);

/** The reason Lebron refused the report, as `/api/v1/mall/trades` relays it (ITEMDB-87F). */
const getLebronError = (error: unknown): LebronError | null => {
  if (!axios.isAxiosError(error)) return null;
  const data = error.response?.data;
  if (!LEBRON_ERROR_CODES.has(data?.error)) return null;
  return {
    code: data.error,
    items: typeof data.items === 'string' && data.items ? data.items : null,
    message: typeof data.message === 'string' && data.message ? data.message : null,
  };
};

const getInvalidReason = (
  offered: ReportTradeItem[],
  received: ReportTradeItem[],
  tooLong: boolean
) => {
  if (offered.length === 0 || received.length === 0) return 'empty-side';
  if (tooLong) return 'too-long';
  const pvError = [...offered, ...received]
    .map((item) => getPVErrorCode(item.personalValue))
    .find(Boolean);
  return pvError ? `pv-${pvError}` : 'quantity';
};

export function NCTradeReportSkeleton() {
  return (
    <Flex direction="column" gap={4} w="100%" maxW="1160px" mx="auto">
      <Skeleton h="54px" borderRadius="xl" />
      <Grid templateColumns={{ base: '1fr', lg: '1fr 1fr' }} gap={4}>
        <Skeleton h="300px" borderRadius="xl" />
        <Skeleton h="300px" borderRadius="xl" />
      </Grid>
      <Skeleton h="140px" borderRadius="xl" />
    </Flex>
  );
}

export function NCTradeReportWorkbench({
  initialUser,
  stapleItems = {},
}: NCTradeReportWorkbenchProps) {
  const t = useTranslations();
  const { user: authUser, openLogin } = useAuth();

  const effectiveUser = authUser ?? initialUser;
  const canReport = Boolean(effectiveUser && !effectiveUser.banned);

  // once per page view (effects run twice under StrictMode)
  const trackedGate = useRef(false);
  useEffect(() => {
    if (canReport || trackedGate.current) return;
    trackedGate.current = true;
    trackEventWhenReady('nc-report-login-gate-view');
  }, [canReport]);

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!canReport) {
    return (
      <Center w="100%" my={4}>
        <Flex
          bg="blackAlpha.400"
          borderWidth="1px"
          borderColor="whiteAlpha.200"
          p={6}
          borderRadius="xl"
          flexFlow="column"
          gap={4}
          textAlign="center"
          maxW="460px"
          w="100%"
        >
          <Text fontSize="sm" fontWeight="medium">
            {t('Owls.login-required')}
          </Text>
          <Text fontSize="sm" color="gray.400">
            {t('Owls.create-account-cta')}
          </Text>
          <Button
            size="sm"
            colorPalette="yellow"
            alignSelf="center"
            onClick={() => openLogin('nc-report', { trigger: 'nc-report-page' })}
          >
            <BsBoxArrowInRight />
            {t('Layout.login')}
          </Button>
        </Flex>
      </Center>
    );
  }

  if (!isHydrated) {
    return <NCTradeReportSkeleton />;
  }

  return (
    <WorkbenchInner
      initialDraft={loadSavedDraft()}
      initialFailed={loadFailedReports()}
      stapleItems={stapleItems}
    />
  );
}

function WorkbenchInner({
  initialDraft,
  initialFailed,
  stapleItems,
}: {
  initialDraft: SavedDraft | null;
  initialFailed: FailedTradeRecord[];
  stapleItems: Record<string, StoredItemRef>;
}) {
  const t = useTranslations();
  const formatter = useFormatter();
  const { waitForApiSession } = useAuth();

  const today = getTodayDateString();
  const yesterday = getYesterdayDateString();

  const initialDate = initialDraft?.date || today;
  const initialDateMode: DateMode =
    initialDate === today ? 'today' : initialDate === yesterday ? 'yesterday' : 'custom';

  const hasInitialContent = Boolean(
    initialDraft &&
    (initialDraft.offered.length > 0 ||
      initialDraft.received.length > 0 ||
      initialDraft.notes.trim().length > 0)
  );

  const [offered, setOffered] = useState<ReportTradeItem[]>(() => initialDraft?.offered ?? []);
  const [received, setReceived] = useState<ReportTradeItem[]>(() => initialDraft?.received ?? []);
  const [date, setDate] = useState<string>(() => initialDate);
  const [dateMode, setDateMode] = useState<DateMode>(() => initialDateMode);
  const [notes, setNotes] = useState<string>(() => initialDraft?.notes ?? '');
  const [showErrors, setShowErrors] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [hasSubmitError, setHasSubmitError] = useState<boolean>(false);
  /** Only read while `hasSubmitError` is true; every failed submit sets it again. */
  const [lebronError, setLebronError] = useState<LebronError | null>(null);
  const [submittedTrade, setSubmittedTrade] = useState<LebronTrade | null>(null);
  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(() =>
    hasInitialContent ? (initialDraft?.updatedAt ?? null) : null
  );
  const [failedReports, setFailedReports] = useState<FailedTradeRecord[]>(() => initialFailed);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryFailedId, setRetryFailedId] = useState<string | null>(null);

  const customDateInputRef = useRef<HTMLInputElement>(null);

  // once per mount: did the user come back to a saved draft or pending failed reports?
  const trackedRestore = useRef(false);
  useEffect(() => {
    if (trackedRestore.current) return;
    trackedRestore.current = true;
    if (!hasInitialContent && initialFailed.length === 0) return;
    trackEventWhenReady('nc-report-restored', {
      draft: hasInitialContent,
      saved: initialFailed.length,
    });
  }, [hasInitialContent, initialFailed.length]);

  useEffect(() => {
    const hasContent = offered.length > 0 || received.length > 0 || notes.trim().length > 0;
    if (!hasContent || submittedTrade) {
      saveDraftToStorage(null);
      return;
    }
    saveDraftToStorage({
      offered,
      received,
      date,
      notes,
      updatedAt: format(new Date(), 'HH:mm'),
    });
  }, [offered, received, date, notes, submittedTrade]);

  useEffect(() => {
    saveFailedReports(failedReports);
  }, [failedReports]);

  const formatDisplayDate = (dateStr: string) => {
    try {
      return formatter.dateTime(new UTCDate(dateStr), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'utc',
      });
    } catch {
      return dateStr;
    }
  };

  const offeredSummary = summarizeSideCaps(offered);
  const receivedSummary = summarizeSideCaps(received);
  const balance = getBalanceStatus(offeredSummary, receivedSummary);

  const balanceLabel = (() => {
    switch (balance.key) {
      case 'waiting':
        return t('Owls.balance-waiting');
      case 'fill-pv':
        return t('Owls.balance-fill-pv');
      case 'balanced':
        return t('Owls.balance-balanced');
      case 'small-gap':
        return t('Owls.balance-small-gap');
      case 'gap':
        return t('Owls.balance-gap', { gap: balance.gap });
    }
  })();

  const offeredFormatted = offered.length > 0 ? formatLebronSide(offered) : '';
  const receivedFormatted = received.length > 0 ? formatLebronSide(received) : '';
  const offeredTooLong = offeredFormatted.length > NC_TRADE_SIDE_MAX_LENGTH;
  const receivedTooLong = receivedFormatted.length > NC_TRADE_SIDE_MAX_LENGTH;

  const canSubmit =
    offered.length > 0 &&
    received.length > 0 &&
    !offeredTooLong &&
    !receivedTooLong &&
    offered.every((i) => isValidPV(i.personalValue) && i.quantity >= 1) &&
    received.every((i) => isValidPV(i.personalValue) && i.quantity >= 1);

  const hasAnyDraft = offered.length > 0 || received.length > 0 || notes.trim().length > 0;

  const selectDateMode = (mode: DateMode) => {
    setDateMode(mode);
    if (mode === 'today') {
      setDate(today);
    } else if (mode === 'yesterday') {
      setDate(yesterday);
    } else {
      setTimeout(() => {
        customDateInputRef.current?.focus();
      }, 0);
    }
  };

  const addSearchItem = (side: TradeSide, result: ItemData | string) => {
    const source: ItemAddSource = typeof result === 'string' ? 'free-text' : 'search';
    trackReportEvent('nc-report-add-item', { side, source });
    setShowErrors(false);
    setHasSubmitError(false);
    setSubmittedTrade(null);
    const incoming = createReportItemFromSearch(result);
    if (side === 'offered') {
      setOffered((prev) => upsertReportItem(prev, incoming));
    } else {
      setReceived((prev) => upsertReportItem(prev, incoming));
    }
  };

  const addStaple = (side: TradeSide, staple: StaplePreset) => {
    trackReportEvent('nc-report-add-item', { side, source: 'staple', staple: staple.key });
    setShowErrors(false);
    setHasSubmitError(false);
    setSubmittedTrade(null);
    const incoming = createReportItemFromStaple(staple, stapleItems[staple.key]);
    if (side === 'offered') {
      setOffered((prev) => upsertReportItem(prev, incoming));
    } else {
      setReceived((prev) => upsertReportItem(prev, incoming));
    }
  };

  const updateItem = (side: TradeSide, id: string, patch: Partial<ReportTradeItem>) => {
    setShowErrors(false);
    setHasSubmitError(false);
    const updater = (prev: ReportTradeItem[]) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item));
    if (side === 'offered') setOffered(updater);
    else setReceived(updater);
  };

  const removeItem = (side: TradeSide, id: string) => {
    setHasSubmitError(false);
    const filter = (prev: ReportTradeItem[]) => prev.filter((item) => item.id !== id);
    if (side === 'offered') setOffered(filter);
    else setReceived(filter);
  };

  const swapSides = () => {
    trackReportEvent('nc-report-swap');
    setOffered(received);
    setReceived(offered);
  };

  const getSubmitErrorText = () => {
    if (lebronError?.code === 'items-not-found' && lebronError.items)
      return t('Owls.items-not-found', { items: lebronError.items });
    if (lebronError?.code === 'lebron-invalid-input')
      return lebronError.message
        ? t('Owls.lebron-invalid-input-message', { message: lebronError.message })
        : t('Owls.lebron-invalid-input');
    if (lebronError?.code === 'lebron-server-error') return t('Owls.lebron-server-error');
    return t('Owls.send-error');
  };

  const resetForNext = () => {
    setOffered([]);
    setReceived([]);
    setNotes('');
    setDate(today);
    setDateMode('today');
    setShowErrors(false);
    setHasSubmitError(false);
    setSubmittedTrade(null);
    setRestoredDraftAt(null);
    saveDraftToStorage(null);
  };

  const handleSubmit = async () => {
    const submitData = {
      dateMode,
      items: offered.length + received.length,
      hasNotes: notes.trim().length > 0,
      balance: balance.key,
      retry: hasSubmitError,
      restoredDraft: Boolean(restoredDraftAt),
    };

    if (!canSubmit) {
      trackReportEvent('nc-report-submit', {
        ...submitData,
        result: 'invalid',
        reason: getInvalidReason(offered, received, offeredTooLong || receivedTooLong),
      });
      setShowErrors(true);
      return;
    }

    setIsSubmitting(true);
    setHasSubmitError(false);

    const payload = toApiTradePayload({ offered, received, notes, date });

    try {
      await waitForApiSession();
      const res = await axios.post('/api/v1/mall/trades', payload);
      if (res.status !== 200) throw new Error('Error submitting trade');

      trackReportEvent('nc-report-submit', { ...submitData, result: 'success' });
      saveDraftToStorage(null);
      setRestoredDraftAt(null);
      setSubmittedTrade(tradeReportToLebronTrade(payload));
    } catch (error) {
      trackReportEvent('nc-report-submit', {
        ...submitData,
        result: 'error',
        code: getSubmitErrorCode(error),
      });
      setLebronError(getLebronError(error));
      const summary = `${formatLebronSide(offered)} ⇄ ${formatLebronSide(received)}`;
      const trimmedNotes = notes.trim();

      setFailedReports((prev) => {
        const alreadySaved = prev.some(
          (entry) =>
            entry.summary === summary && entry.date === date && entry.notes === trimmedNotes
        );
        if (alreadySaved) return prev;
        return [
          {
            id: nextReportItemId('failed'),
            offered,
            received,
            date,
            notes: trimmedNotes,
            failedAt: format(new Date(), 'HH:mm'),
            summary,
          },
          ...prev,
        ];
      });
      setHasSubmitError(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryFailed = async (failed: FailedTradeRecord) => {
    setRetryingId(failed.id);
    setRetryFailedId(null);

    const payload = toApiTradePayload({
      offered: failed.offered,
      received: failed.received,
      notes: failed.notes,
      date: failed.date,
    });

    try {
      await waitForApiSession();
      const res = await axios.post('/api/v1/mall/trades', payload);
      if (res.status !== 200) throw new Error('Error submitting trade');

      trackReportEvent('nc-report-saved-action', { action: 'retry', result: 'success' });
      setFailedReports((prev) => prev.filter((item) => item.id !== failed.id));
    } catch (error) {
      trackReportEvent('nc-report-saved-action', {
        action: 'retry',
        result: 'error',
        code: getSubmitErrorCode(error),
      });
      setRetryFailedId(failed.id);
      setFailedReports((prev) =>
        prev.map((item) =>
          item.id === failed.id ? { ...item, failedAt: format(new Date(), 'HH:mm') } : item
        )
      );
    } finally {
      setRetryingId(null);
    }
  };

  const handleLoadFailedIntoEditor = (failed: FailedTradeRecord) => {
    trackReportEvent('nc-report-saved-action', { action: 'edit' });
    setOffered(failed.offered);
    setReceived(failed.received);
    setNotes(failed.notes);
    setDate(failed.date);
    setDateMode(
      failed.date === today ? 'today' : failed.date === yesterday ? 'yesterday' : 'custom'
    );
    setShowErrors(false);
    setHasSubmitError(false);
    setSubmittedTrade(null);
    setFailedReports((prev) => prev.filter((item) => item.id !== failed.id));
  };

  return (
    <Flex direction="column" gap={4} w="100%" maxW="1160px" mx="auto">
      {/* Restored draft banner */}
      {restoredDraftAt && !submittedTrade && (
        <Flex
          align="center"
          justify="space-between"
          gap={3}
          px={4}
          py={2.5}
          bg="yellow.500/15"
          borderRadius="xl"
          borderWidth="1px"
          borderColor="yellow.400/40"
          flexWrap="wrap"
        >
          <Flex align="center" gap={2} fontSize="xs" color="yellow.200">
            <BsCloudCheck size={15} />
            <Text>
              {t.rich('Owls.draft-restored', {
                time: restoredDraftAt,
                b: (chunk) => <b>{chunk}</b>,
              })}
            </Text>
          </Flex>
          <Button
            size="2xs"
            variant="ghost"
            colorPalette="yellow"
            onClick={() => {
              trackReportEvent('nc-report-clear', { from: 'draft-banner' });
              resetForNext();
            }}
          >
            {t('Owls.discard-draft')}
          </Button>
        </Flex>
      )}

      {/* Saved / failed reports waiting for retry */}
      {failedReports.length > 0 && (
        <Flex
          direction="column"
          gap={2.5}
          p={4}
          bg="orange.500/10"
          borderRadius="xl"
          borderWidth="1px"
          borderColor="orange.400/45"
        >
          <Flex align="center" justify="space-between" gap={2} flexWrap="wrap">
            <Flex align="center" gap={2} color="orange.200">
              <BsExclamationTriangleFill />
              <Heading as="h3" size="xs">
                {t('Owls.saved-failed-title', { count: failedReports.length })}
              </Heading>
            </Flex>
            <Text fontSize="2xs" color="whiteAlpha.650">
              {t('Owls.saved-failed-hint')}
            </Text>
          </Flex>

          <Flex direction="column" gap={2}>
            {failedReports.map((failed) => (
              <Flex
                key={failed.id}
                direction={{ base: 'column', md: 'row' }}
                align={{ base: 'stretch', md: 'center' }}
                justify="space-between"
                gap={2.5}
                p={3}
                bg="blackAlpha.400"
                borderRadius="lg"
                borderWidth="1px"
                borderColor={retryFailedId === failed.id ? 'red.400/60' : 'whiteAlpha.150'}
              >
                <Box minW={0} flex={1}>
                  <Flex align="center" gap={2} flexWrap="wrap">
                    <Badge size="xs" colorPalette="orange" variant="subtle">
                      {formatDisplayDate(failed.date)}
                    </Badge>
                    <Text fontSize="2xs" color="orange.200">
                      {t('Owls.failed-at', { time: failed.failedAt })}
                    </Text>
                  </Flex>
                  <Text fontSize="xs" mt={1} color="whiteAlpha.900" lineClamp={2}>
                    {failed.summary}
                  </Text>
                  {failed.notes && (
                    <Text fontSize="2xs" color="whiteAlpha.500" mt={0.5} lineClamp={1}>
                      {failed.notes}
                    </Text>
                  )}
                  {retryFailedId === failed.id && (
                    <Text fontSize="2xs" color="red.300" mt={1}>
                      {t('Owls.send-error')}
                    </Text>
                  )}
                </Box>

                <Flex align="center" gap={1.5} flexShrink={0}>
                  <Button
                    size="xs"
                    colorPalette="yellow"
                    loading={retryingId === failed.id}
                    onClick={() => handleRetryFailed(failed)}
                  >
                    <BsArrowClockwise />
                    {t('Owls.retry-now')}
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => handleLoadFailedIntoEditor(failed)}
                  >
                    <BsPencilSquare />
                    {t('Owls.edit-saved')}
                  </Button>
                  <IconButton
                    aria-label={t('General.delete')}
                    size="xs"
                    variant="ghost"
                    colorPalette="red"
                    onClick={() => {
                      trackReportEvent('nc-report-saved-action', { action: 'delete' });
                      setFailedReports((prev) => prev.filter((entry) => entry.id !== failed.id));
                    }}
                  >
                    <BsTrash3 />
                  </IconButton>
                </Flex>
              </Flex>
            ))}
          </Flex>
        </Flex>
      )}

      {/* Success state after real submission */}
      {submittedTrade ? (
        <Flex
          direction="column"
          align="center"
          gap={4}
          p={6}
          bg="gray.700"
          borderRadius="xl"
          borderWidth="1px"
          borderColor="green.400/50"
          textAlign="center"
        >
          <Box color="green.300">
            <BsCheckCircleFill size={36} />
          </Box>
          <Heading as="h2" size="md">
            {t('General.success')}!
          </Heading>
          <Text fontSize="sm" color="whiteAlpha.800" maxW="48ch">
            {t('Owls.success-text')}
          </Text>
          <Box w="100%" maxW="480px">
            <NCTradeHistoryCard trade={submittedTrade} />
          </Box>
          <Button
            colorPalette="yellow"
            size="md"
            onClick={() => {
              trackReportEvent('nc-report-send-another');
              resetForNext();
            }}
          >
            {t('Owls.send-another-trade')}
          </Button>
        </Flex>
      ) : (
        <>
          {/* Top balance & quick actions bar */}
          <Flex
            direction={{ base: 'column', md: 'row' }}
            align={{ base: 'stretch', md: 'center' }}
            justify="space-between"
            gap={3}
            px={4}
            py={3}
            bg="gray.700"
            borderRadius="xl"
            borderWidth="1px"
            borderColor="whiteAlpha.200"
          >
            <Flex align="center" gap={2.5} flexWrap="wrap">
              <Badge colorPalette="orange" variant="subtle" size="md">
                {t('Owls.you-offered')}: {offeredSummary.label}
              </Badge>
              <IconButton
                aria-label={t('Owls.swap-sides')}
                title={t('Owls.swap-sides')}
                size="xs"
                variant="outline"
                onClick={swapSides}
                disabled={offered.length === 0 && received.length === 0}
              >
                <BsArrowLeftRight />
              </IconButton>
              <Badge colorPalette="teal" variant="subtle" size="md">
                {t('Owls.you-received')}: {receivedSummary.label}
              </Badge>
              <Badge colorPalette={balance.colorPalette} variant="solid" size="sm">
                {balanceLabel}
              </Badge>
            </Flex>

            <Flex align="center" gap={2} flexWrap="wrap">
              {hasAnyDraft && (
                <>
                  <Flex align="center" gap={1} fontSize="2xs" color="whiteAlpha.600" mr={1}>
                    <BsCloudCheck />
                    <Text>{t('Owls.draft-saved')}</Text>
                  </Flex>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      trackReportEvent('nc-report-clear', { from: 'toolbar' });
                      resetForNext();
                    }}
                  >
                    {t('Owls.clear-form')}
                  </Button>
                </>
              )}
            </Flex>
          </Flex>

          {/* Split-screen dual workbench */}
          <Grid
            templateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) minmax(0, 1fr)' }}
            gap={4}
            alignItems="stretch"
          >
            <WorkbenchSidePanel
              side="offered"
              title={t('Owls.you-offered')}
              subtitle={t('Owls.items-you-offered-text')}
              placeholder={t('Owls.search-offered-placeholder')}
              accent="orange"
              items={offered}
              totalLabel={offeredSummary.label}
              formattedLength={offeredFormatted.length}
              showErrors={showErrors}
              onAddSearch={(res) => addSearchItem('offered', res)}
              onAddStaple={(staple) => addStaple('offered', staple)}
              onUpdate={(id, patch) => updateItem('offered', id, patch)}
              onRemove={(id) => removeItem('offered', id)}
            />
            <WorkbenchSidePanel
              side="received"
              title={t('Owls.you-received')}
              subtitle={t('Owls.items-you-received-text')}
              placeholder={t('Owls.search-received-placeholder')}
              accent="teal"
              items={received}
              totalLabel={receivedSummary.label}
              formattedLength={receivedFormatted.length}
              showErrors={showErrors}
              onAddSearch={(res) => addSearchItem('received', res)}
              onAddStaple={(staple) => addStaple('received', staple)}
              onUpdate={(id, patch) => updateItem('received', id, patch)}
              onRemove={(id) => removeItem('received', id)}
            />
          </Grid>

          {/* Always-visible Date & Notes section */}
          <Grid
            templateColumns={{ base: '1fr', md: 'minmax(0, 0.95fr) minmax(0, 1.35fr)' }}
            gap={4}
            p={4}
            bg="gray.700"
            borderRadius="xl"
            borderWidth="1px"
            borderColor="whiteAlpha.200"
            alignItems="start"
          >
            {/* 3-way Date selector: Today | Yesterday | Other date */}
            <Flex direction="column" gap={2.5} minW={0}>
              <Flex align="center" justify="space-between" gap={2}>
                <Text fontSize="xs" fontWeight="bold" color="whiteAlpha.800">
                  {t('Owls.when-did-this-trade-happen')}
                </Text>
                <Badge size="xs" variant="subtle" colorPalette="yellow">
                  {formatDisplayDate(date)}
                </Badge>
              </Flex>

              <Grid templateColumns="repeat(3, minmax(0, 1fr))" gap={2}>
                <Button
                  size="sm"
                  variant={dateMode === 'today' ? 'solid' : 'outline'}
                  colorPalette={dateMode === 'today' ? 'yellow' : 'gray'}
                  borderColor={dateMode === 'today' ? undefined : 'whiteAlpha.250'}
                  onClick={() => selectDateMode('today')}
                >
                  {t('Owls.date-today')}
                </Button>
                <Button
                  size="sm"
                  variant={dateMode === 'yesterday' ? 'solid' : 'outline'}
                  colorPalette={dateMode === 'yesterday' ? 'yellow' : 'gray'}
                  borderColor={dateMode === 'yesterday' ? undefined : 'whiteAlpha.250'}
                  onClick={() => selectDateMode('yesterday')}
                >
                  {t('Owls.date-yesterday')}
                </Button>
                <Button
                  size="sm"
                  variant={dateMode === 'custom' ? 'solid' : 'outline'}
                  colorPalette={dateMode === 'custom' ? 'yellow' : 'gray'}
                  borderColor={dateMode === 'custom' ? undefined : 'whiteAlpha.250'}
                  onClick={() => selectDateMode('custom')}
                >
                  <BsCalendar3 />
                  {t('Owls.date-custom')}
                </Button>
              </Grid>

              {dateMode === 'custom' ? (
                <Flex
                  align="center"
                  gap={2.5}
                  p={2.5}
                  bg="blackAlpha.300"
                  borderRadius="lg"
                  borderWidth="1px"
                  borderColor="yellow.400/40"
                >
                  <Text fontSize="xs" color="whiteAlpha.750" flexShrink={0}>
                    {t('Owls.date-pick-day')}
                  </Text>
                  <Input
                    ref={customDateInputRef}
                    type="date"
                    size="sm"
                    variant="subtle"
                    value={date}
                    max={today}
                    onChange={(e) => {
                      const val = e.target.value || today;
                      setDate(val);
                      if (val === today) setDateMode('today');
                      else if (val === yesterday) setDateMode('yesterday');
                      else setDateMode('custom');
                    }}
                  />
                </Flex>
              ) : (
                <Text fontSize="2xs" color="whiteAlpha.550">
                  {t.rich('Owls.date-custom-hint', {
                    b: (chunk) => <b>{chunk}</b>,
                  })}
                </Text>
              )}
            </Flex>

            {/* Always-visible Notes field */}
            <Flex direction="column" gap={1.5} minW={0}>
              <Flex align="center" justify="space-between" gap={2}>
                <Text fontSize="xs" fontWeight="bold" color="whiteAlpha.800">
                  {t('Owls.notes-and-comments-optional')}
                </Text>
                <Text fontSize="2xs" color="whiteAlpha.500">
                  {notes.length}/{NC_TRADE_NOTES_MAX_LENGTH}
                </Text>
              </Flex>
              <Textarea
                size="sm"
                rows={3}
                variant="subtle"
                bg="blackAlpha.300"
                placeholder={t('Owls.notes-placeholder')}
                maxLength={NC_TRADE_NOTES_MAX_LENGTH}
                value={notes}
                onChange={(e) => setNotes(e.target.value.slice(0, NC_TRADE_NOTES_MAX_LENGTH))}
              />
              {t('Owls.please-send-your-notes-and-comments-in-english').trim() && (
                <Text fontSize="2xs" color="whiteAlpha.550">
                  {t('Owls.please-send-your-notes-and-comments-in-english')}
                </Text>
              )}
            </Flex>
          </Grid>

          {/* Single-report notice between Date/Notes and Submit */}
          <Flex
            align="center"
            gap={2.5}
            px={4}
            py={2.5}
            bg="yellow.500/10"
            borderRadius="xl"
            borderWidth="1px"
            borderColor="yellow.400/30"
          >
            <Box color="yellow.300" flexShrink={0} aria-hidden="true">
              <BsInfoCircle size={15} />
            </Box>
            <Text fontSize="xs" color="whiteAlpha.850">
              {t.rich('Owls.report-once-notice', {
                b: (chunk) => <b>{chunk}</b>,
              })}
            </Text>
          </Flex>

          {/* Live summary + 1-click submit footer */}
          <Flex
            direction="column"
            gap={3}
            p={4}
            bg="blackAlpha.500"
            borderRadius="xl"
            borderWidth="1px"
            borderColor={hasSubmitError ? 'red.400/70' : 'yellow.500/40'}
          >
            <Flex
              direction={{ base: 'column', md: 'row' }}
              align={{ base: 'stretch', md: 'center' }}
              justify="space-between"
              gap={3}
            >
              <Flex direction="column" gap={1} minW={0} flex={1}>
                {hasSubmitError ? (
                  <Flex direction="column" gap={1}>
                    <Flex align="center" gap={2} color="red.300">
                      <BsExclamationTriangleFill />
                      <Text fontSize="xs" fontWeight="semibold">
                        {getSubmitErrorText()}
                      </Text>
                    </Flex>
                    <Text fontSize="2xs" color="orange.200">
                      {t('Owls.saved-locally-on-error')}
                    </Text>
                  </Flex>
                ) : (
                  <Text
                    fontSize="2xs"
                    fontWeight="bold"
                    textTransform="uppercase"
                    letterSpacing="0.12em"
                    color="yellow.300"
                  >
                    {t('Owls.live-preview-label', { date: formatDisplayDate(date) })}
                  </Text>
                )}

                <Text fontSize="xs" color="whiteAlpha.850" lineClamp={2}>
                  {offeredFormatted || '—'}{' '}
                  <Text as="span" color="yellow.300" fontWeight="bold">
                    ⇄
                  </Text>{' '}
                  {receivedFormatted || '—'}
                </Text>

                {showErrors && !canSubmit && (
                  <Text fontSize="xs" color="red.300">
                    {t('Owls.validation-summary-error')}
                  </Text>
                )}
              </Flex>

              <Flex gap={2} flexShrink={0} flexWrap="wrap">
                {hasSubmitError && (
                  <Button
                    size="md"
                    variant="outline"
                    onClick={() => {
                      trackReportEvent('nc-report-clear', { from: 'submit-error' });
                      resetForNext();
                    }}
                  >
                    {t('Owls.clear-editor-saved')}
                  </Button>
                )}
                <Button
                  colorPalette="yellow"
                  size="md"
                  loading={isSubmitting}
                  onClick={handleSubmit}
                  disabled={offered.length === 0 && received.length === 0}
                >
                  {hasSubmitError ? <BsArrowClockwise /> : <BsSendFill />}
                  {hasSubmitError ? t('Owls.retry-submit') : t('Owls.submit-trade')}
                </Button>
              </Flex>
            </Flex>

            <Separator borderColor="whiteAlpha.150" />

            <Text fontSize="2xs" color="whiteAlpha.550">
              {t('Owls.terms-msg')}
            </Text>
          </Flex>
        </>
      )}
    </Flex>
  );
}

type WorkbenchSidePanelProps = {
  side: TradeSide;
  title: string;
  subtitle: string;
  placeholder: string;
  accent: 'orange' | 'teal';
  items: ReportTradeItem[];
  totalLabel: string;
  formattedLength: number;
  showErrors: boolean;
  onAddSearch: (item: ItemData | string) => void;
  onAddStaple: (staple: StaplePreset) => void;
  onUpdate: (id: string, patch: Partial<ReportTradeItem>) => void;
  onRemove: (id: string) => void;
};

function WorkbenchSidePanel({
  title,
  subtitle,
  placeholder,
  accent,
  items,
  totalLabel,
  formattedLength,
  showErrors,
  onAddSearch,
  onAddStaple,
  onUpdate,
  onRemove,
}: WorkbenchSidePanelProps) {
  const t = useTranslations();
  const isEmptyError = showErrors && items.length === 0;
  const isTooLong = formattedLength > NC_TRADE_SIDE_MAX_LENGTH;

  return (
    <Flex
      direction="column"
      gap={3}
      p={4}
      bg="gray.700"
      borderRadius="xl"
      borderWidth="1px"
      borderColor={isEmptyError || isTooLong ? 'red.400' : 'whiteAlpha.200'}
      minW={0}
    >
      <Flex align="flex-start" justify="space-between" gap={2}>
        <Box>
          <Flex align="center" gap={2}>
            <Box w="8px" h="8px" borderRadius="full" bg={`${accent}.400`} />
            <Heading as="h2" size="sm">
              {title}
            </Heading>
          </Flex>
          <Text fontSize="xs" color="whiteAlpha.600" mt={0.5}>
            {subtitle}
          </Text>
        </Box>
        <Badge colorPalette={accent} variant="subtle" size="sm">
          {totalLabel}
        </Badge>
      </Flex>

      {/* Live NC item search */}
      <NCItemSearch size="sm" placeholder={placeholder} onSelect={onAddSearch} />

      {/* 1-click NC staples (never auto-fill PV) */}
      <Flex gap={1.5} flexWrap="wrap" align="center">
        <Text fontSize="2xs" color="whiteAlpha.500" mr={0.5}>
          {t('Owls.shortcuts-label')}
        </Text>
        {NC_STAPLES.map((staple) => (
          <Button
            key={staple.key}
            size="2xs"
            variant="outline"
            borderColor="whiteAlpha.200"
            _hover={{ borderColor: `${accent}.300`, bg: 'whiteAlpha.100' }}
            onClick={() => onAddStaple(staple)}
            title={staple.itemName}
          >
            + {staple.shortLabel}
          </Button>
        ))}
      </Flex>

      <Separator borderColor="whiteAlpha.150" />

      {/* Compact inline item rows */}
      {items.length === 0 ? (
        <Flex
          direction="column"
          align="center"
          justify="center"
          py={8}
          px={4}
          borderRadius="lg"
          borderWidth="1px"
          borderStyle="dashed"
          borderColor={isEmptyError ? 'red.400' : 'whiteAlpha.200'}
          bg="blackAlpha.200"
          textAlign="center"
          flex={1}
        >
          <Text fontSize="xs" color={isEmptyError ? 'red.300' : 'whiteAlpha.500'}>
            {isEmptyError ? t('Owls.empty-side-error') : t('Owls.empty-side-hint')}
          </Text>
        </Flex>
      ) : (
        <Flex direction="column" gap={2} flex={1}>
          {items.map((item) => {
            const pvErrCode = showErrors ? getPVErrorCode(item.personalValue) : null;
            const pvErrMsg =
              pvErrCode === 'required'
                ? t('Owls.pv-required-error')
                : pvErrCode === 'min'
                  ? t('Owls.pv-min-error')
                  : pvErrCode === 'format'
                    ? t('Owls.pv-format-error')
                    : pvErrCode === 'inverted'
                      ? t('Owls.pv-inverted-error')
                      : null;

            const suggestions = getItemPVSuggestions(item);
            const fallbackIcon =
              item.tag === 'gbc' || item.tag === 'bfgbc' ? '/icons/giftbox.png' : '/icons/nc.png';

            return (
              <Flex
                key={item.id}
                direction="column"
                gap={2}
                p={2.5}
                bg="blackAlpha.300"
                borderRadius="lg"
                borderWidth="1px"
                borderColor={pvErrMsg ? 'red.400' : 'whiteAlpha.150'}
              >
                <Flex align="center" gap={2.5} minW={0}>
                  <Image
                    src={item.item?.image ?? fallbackIcon}
                    alt={item.itemName}
                    boxSize="40px"
                    borderRadius="md"
                    bg="blackAlpha.400"
                    objectFit="contain"
                    flexShrink={0}
                  />
                  <Flex direction="column" flex={1} minW={0}>
                    <Flex align="center" gap={1.5} minW={0}>
                      {item.item?.slug ? (
                        <Link
                          asChild
                          fontSize="sm"
                          fontWeight="medium"
                          lineClamp={1}
                          title={item.itemName}
                        >
                          <MainLink
                            href={`/item/${item.item.slug}`}
                            prefetch={false}
                            target="_blank"
                          >
                            {item.itemName}
                          </MainLink>
                        </Link>
                      ) : (
                        <Text fontSize="sm" fontWeight="medium" lineClamp={1} title={item.itemName}>
                          {item.itemName}
                        </Text>
                      )}
                      {item.tag === 'volatile' && (
                        <Badge size="xs" colorPalette="orange" variant="subtle" flexShrink={0}>
                          {t('ItemPage.lebron-volatile')}
                        </Badge>
                      )}
                    </Flex>
                    {suggestions.length === 0 && (
                      <Text fontSize="2xs" color="whiteAlpha.500" mt={0.5}>
                        {t('Owls.no-guide-hint')}
                      </Text>
                    )}
                  </Flex>
                  <IconButton
                    aria-label={`${t('General.delete')} ${item.itemName}`}
                    size="xs"
                    variant="ghost"
                    colorPalette="red"
                    onClick={() => onRemove(item.id)}
                  >
                    <BsTrash3 />
                  </IconButton>
                </Flex>

                <Flex align="center" justify="space-between" gap={2} flexWrap="wrap">
                  <Flex align="center" gap={1.5} flexWrap="wrap">
                    <Text fontSize="2xs" color="whiteAlpha.650" fontWeight="semibold">
                      {item.quantity > 1 ? t('Owls.your-pv-per-unit') : t('Owls.your-pv-short')}
                    </Text>
                    <Input
                      size="xs"
                      w="84px"
                      variant="subtle"
                      placeholder={t('Owls.pv-placeholder')}
                      borderWidth="1px"
                      borderColor={pvErrMsg ? 'red.400' : 'whiteAlpha.200'}
                      value={item.personalValue}
                      onChange={(e) => onUpdate(item.id, { personalValue: e.target.value })}
                    />

                    {/* Item-specific strong suggestion chips ONLY */}
                    {suggestions.map((chip) => {
                      const isPicked = item.personalValue.trim() === chip.value;
                      const chipLabel =
                        chip.kind === 'lebron'
                          ? t('Owls.lebron-caps-chip', { range: chip.label })
                          : chip.label;

                      return (
                        <Button
                          key={`${chip.kind}-${chip.value}`}
                          size="2xs"
                          h="22px"
                          px={2}
                          variant={isPicked ? 'solid' : 'outline'}
                          colorPalette={isPicked ? 'yellow' : 'gray'}
                          borderColor={isPicked ? undefined : 'whiteAlpha.250'}
                          onClick={() => {
                            trackReportEvent('nc-report-pv-chip', {
                              kind: chip.kind,
                              range: chip.value.includes('-'),
                            });
                            onUpdate(item.id, { personalValue: chip.value });
                          }}
                        >
                          {chipLabel}
                        </Button>
                      );
                    })}
                  </Flex>

                  <Flex align="center" gap={1}>
                    <Text fontSize="2xs" color="whiteAlpha.600">
                      {t('General.quantity')}
                    </Text>
                    <IconButton
                      aria-label="-"
                      size="2xs"
                      variant="outline"
                      onClick={() =>
                        onUpdate(item.id, {
                          quantity: Math.max(1, (Number(item.quantity) || 1) - 1),
                        })
                      }
                      disabled={item.quantity <= 1}
                    >
                      <BsDash />
                    </IconButton>
                    <Text fontSize="xs" fontWeight="bold" minW="20px" textAlign="center">
                      {item.quantity}
                    </Text>
                    <IconButton
                      aria-label="+"
                      size="2xs"
                      variant="outline"
                      onClick={() =>
                        onUpdate(item.id, { quantity: (Number(item.quantity) || 1) + 1 })
                      }
                    >
                      <BsPlus />
                    </IconButton>
                  </Flex>
                </Flex>

                {pvErrMsg && (
                  <Text fontSize="2xs" color="red.300">
                    {pvErrMsg}
                  </Text>
                )}
              </Flex>
            );
          })}
        </Flex>
      )}

      {isTooLong && (
        <Text fontSize="xs" color="red.300">
          {t('Owls.side-max-length-error', { count: formattedLength })}
        </Text>
      )}
    </Flex>
  );
}
