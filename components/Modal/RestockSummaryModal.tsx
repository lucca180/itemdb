'use client';

import {
  Box,
  Button,
  Center,
  CloseButton,
  Dialog,
  Flex,
  HStack,
  Image,
  Portal,
  Spinner,
  Text,
} from '@chakra-ui/react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FaCopy, FaDownload, FaEye, FaEyeSlash, FaShareAlt } from 'react-icons/fa';
import { generateRestockSummaryImage } from '@app/[locale]/restock/dashboard/actions';
import type {
  RestockSummaryStats,
  RestockSummaryStyle,
} from '@app/[locale]/restock/dashboard/types';
import { useAuth } from '@utils/auth';
import type { PeriodFilter } from '@utils/restock';
import { useToast } from '@utils/theme/toast';

export type RestockSummaryModalProps = {
  isOpen: boolean;
  onClose: () => void;
  stats: RestockSummaryStats;
  filter: PeriodFilter;
};

type StyleOption = {
  id: RestockSummaryStyle;
  labelKey: string;
  aspectRatio: string;
  maxPreviewW: string;
};

const STYLE_OPTIONS: StyleOption[] = [
  {
    id: 'stamps',
    labelKey: 'Restock.summary-style-stamps',
    aspectRatio: '780 / 1120',
    maxPreviewW: '340px',
  },
  {
    id: 'shopkeeper',
    labelKey: 'Restock.summary-style-shopkeeper',
    aspectRatio: '780 / 1120',
    maxPreviewW: '340px',
  },
  {
    id: 'wide',
    labelKey: 'Restock.summary-style-wide',
    aspectRatio: '1240 / 700',
    maxPreviewW: '600px',
  },
  {
    id: 'receipt',
    labelKey: 'Restock.summary-style-receipt',
    aspectRatio: '780 / 1120',
    maxPreviewW: '340px',
  },
];

const STYLE_STORAGE_KEY = 'itemdb_restock_summary_style';

function readSavedStyle(): RestockSummaryStyle {
  if (typeof window === 'undefined') return 'stamps';
  try {
    const saved = window.localStorage.getItem(STYLE_STORAGE_KEY);
    if (STYLE_OPTIONS.some((opt) => opt.id === saved)) {
      return saved as RestockSummaryStyle;
    }
  } catch {
    // Ignore storage access errors.
  }
  return 'stamps';
}

const RestockSummaryModal = ({ isOpen, onClose, stats, filter }: RestockSummaryModalProps) => {
  const t = useTranslations();
  const locale = useLocale();
  const formatter = useFormatter();
  const toast = useToast();
  const { userPref } = useAuth();

  const [style, setStyle] = useState<RestockSummaryStyle>(readSavedStyle);
  const [hideUsername, setHideUsername] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [pendingAction, setPendingAction] = useState<'copy' | 'share' | null>(null);

  const cacheRef = useRef<Map<string, string>>(new Map());
  const hideMisses = Boolean(userPref?.dashboard_hideMisses);

  const { periodLabel, periodShort } = useMemo(() => {
    if (filter.preset === 'lastSession') {
      return {
        periodLabel: t('Restock.last-session'),
        periodShort: locale.startsWith('pt') ? 'SESSÃO' : 'SESSION',
      };
    }
    if (filter.preset === 'today') {
      return {
        periodLabel: t('General.today'),
        periodShort: locale.startsWith('pt') ? 'HOJE' : 'TODAY',
      };
    }
    if (filter.preset === 'yesterday') {
      return {
        periodLabel: t('General.yesterday'),
        periodShort: '1D',
      };
    }
    if (filter.preset === 'halfPriceDay') {
      return {
        periodLabel: t('Restock.half-price-day'),
        periodShort: 'HPD',
      };
    }
    if (filter.timestamp) {
      const formatted = formatter.dateTime(filter.timestamp, {
        month: 'short',
        day: 'numeric',
        timeZone: 'America/Los_Angeles',
      });
      return {
        periodLabel: formatted,
        periodShort: formatted.toUpperCase(),
      };
    }
    const days = filter.timePeriod ?? 30;
    if (days <= 1) {
      const hours = Math.round(days * 24);
      return {
        periodLabel: t('General.last-x-hours', { x: hours }),
        periodShort: `${hours}H`,
      };
    }
    return {
      periodLabel: t('General.last-x-days', { x: days }),
      periodShort: `${days}D`,
    };
  }, [filter, formatter, locale, t]);

  // Clear local cache whenever the underlying dashboard stats change.
  useEffect(() => {
    cacheRef.current.clear();
  }, [stats]);

  useEffect(() => {
    if (!isOpen) return;

    const cacheKey = `${style}|${hideUsername ? 1 : 0}|${hideMisses ? 1 : 0}|${locale}|${periodLabel}`;
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setImageUrl(cached);
      setHasError(false);
      setIsGenerating(false);
      return;
    }

    let cancelled = false;
    setIsGenerating(true);
    setHasError(false);

    void generateRestockSummaryImage({
      stats,
      style,
      locale,
      periodLabel,
      periodShort,
      hideUsername,
      hideMisses,
    })
      .then((dataUrl) => {
        if (cancelled) return;
        if (!dataUrl) {
          setHasError(true);
          return;
        }
        cacheRef.current.set(cacheKey, dataUrl);
        setImageUrl(dataUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        setHasError(true);
      })
      .finally(() => {
        if (!cancelled) setIsGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    style,
    hideUsername,
    hideMisses,
    locale,
    periodLabel,
    periodShort,
    stats,
    retryToken,
  ]);

  const handleSelectStyle = (next: RestockSummaryStyle) => {
    setStyle(next);
    try {
      window.localStorage.setItem(STYLE_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors.
    }
  };

  const activeStyle = STYLE_OPTIONS.find((opt) => opt.id === style) ?? STYLE_OPTIONS[0];

  const handleDownload = () => {
    if (!imageUrl) return;
    const link = document.createElement('a');
    link.download = `itemdb-restock-summary-${style}-${Date.now()}.png`;
    link.href = imageUrl;
    link.click();
  };

  const handleCopy = async () => {
    if (!imageUrl) return;
    setPendingAction('copy');
    try {
      const imgBlob = await (await fetch(imageUrl)).blob();
      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': imgBlob,
        }),
      ]);

      toast({
        id: 'restock-summary-copy-success',
        title: t('General.success'),
        description: t('Restock.image-copied-to-clipboard'),
        status: 'success',
        duration: 4000,
      });
    } catch (err) {
      console.error(err);
      toast({
        id: 'restock-summary-copy-error',
        title: 'Error',
        description: t('General.an-error-occured-please-try-again-later'),
        status: 'error',
        duration: 5000,
      });
    } finally {
      setPendingAction(null);
    }
  };

  const handleShare = async () => {
    if (!imageUrl) return;
    setPendingAction('share');
    try {
      const imgBlob = await (await fetch(imageUrl)).blob();
      const shareData = {
        files: [
          new File([imgBlob], `itemdb-restock-summary-${style}.png`, {
            type: imgBlob.type,
          }),
        ],
        title: t('Restock.restock-summary'),
        text: t('Restock.summary-share-text'),
      };

      if (!navigator.canShare?.(shareData)) {
        throw new Error('Web Share API not supported');
      }

      await navigator.share(shareData);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error(err);
      toast({
        id: 'restock-summary-share-error',
        title: 'Error',
        description: t('General.an-error-occured-please-try-again-later'),
        status: 'error',
        duration: 5000,
      });
    } finally {
      setPendingAction(null);
    }
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={({ open }) => {
        if (!open) onClose();
      }}
      placement="center"
      scrollBehavior="inside"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW={style === 'wide' ? '660px' : '440px'} w="95vw">
            <Dialog.Header>
              <Dialog.Title>{t('Restock.restock-summary')}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body>
              <Flex flexDir="column" align="center" gap={3}>
                {/* Style picker */}
                <Flex gap={1.5} wrap="wrap" justify="center">
                  {STYLE_OPTIONS.map((opt) => (
                    <Button
                      key={opt.id}
                      size="xs"
                      variant={opt.id === style ? 'solid' : 'subtle'}
                      colorPalette={opt.id === style ? 'green' : 'gray'}
                      onClick={() => handleSelectStyle(opt.id)}
                    >
                      {t(opt.labelKey)}
                    </Button>
                  ))}
                </Flex>

                {/* Hide username toggle */}
                <Button
                  size="xs"
                  variant={hideUsername ? 'solid' : 'ghost'}
                  colorPalette={hideUsername ? 'orange' : 'gray'}
                  onClick={() => setHideUsername((v) => !v)}
                >
                  {hideUsername ? <FaEyeSlash /> : <FaEye />}
                  {t('Restock.summary-hide-username')}
                </Button>

                {/* Preview frame */}
                <Box
                  position="relative"
                  w="100%"
                  maxW={activeStyle.maxPreviewW}
                  aspectRatio={activeStyle.aspectRatio}
                  borderRadius="lg"
                  overflow="hidden"
                  bg="blackAlpha.500"
                  boxShadow="0 14px 36px rgba(0, 0, 0, 0.45)"
                >
                  {imageUrl && (
                    <Image
                      src={imageUrl}
                      alt={t('Restock.restock-summary')}
                      w="100%"
                      h="100%"
                      display="block"
                      opacity={isGenerating ? 0.55 : 1}
                      transition="opacity 0.15s ease"
                    />
                  )}

                  {isGenerating && (
                    <Center position="absolute" inset={0} bg="blackAlpha.400">
                      <Spinner />
                    </Center>
                  )}

                  {hasError && !isGenerating && (
                    <Center position="absolute" inset={0} flexDir="column" gap={2} p={4}>
                      <Text fontSize="sm" textAlign="center" color="red.200">
                        {t('General.an-error-occured-please-try-again-later')}
                      </Text>
                      <Button size="xs" onClick={() => setRetryToken((n) => n + 1)}>
                        {t('General.try-again')}
                      </Button>
                    </Center>
                  )}
                </Box>

                {/* Actions */}
                <HStack gap={2} pt={1} flexWrap="wrap" justify="center">
                  <Button
                    colorPalette="green"
                    size="sm"
                    disabled={!imageUrl || isGenerating}
                    onClick={handleDownload}
                  >
                    <FaDownload /> {t('Restock.summary-download')}
                  </Button>
                  <Button
                    colorPalette="gray"
                    variant="subtle"
                    size="sm"
                    disabled={!imageUrl || isGenerating}
                    loading={pendingAction === 'copy'}
                    onClick={handleCopy}
                  >
                    <FaCopy /> {t('Restock.summary-copy')}
                  </Button>
                  {canShare && (
                    <Button
                      colorPalette="gray"
                      variant="subtle"
                      size="sm"
                      disabled={!imageUrl || isGenerating}
                      loading={pendingAction === 'share'}
                      onClick={handleShare}
                    >
                      <FaShareAlt /> {t('Restock.summary-share')}
                    </Button>
                  )}
                </HStack>
              </Flex>
            </Dialog.Body>
            <Dialog.Footer justifyContent="center">
              <Text fontSize="xs" textAlign="center" color="gray.400">
                Leave your feedback and ideas using the Feedback button!
              </Text>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};

export default RestockSummaryModal;
