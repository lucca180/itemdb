'use client';

import { Box, Flex, Image, Text, chakra } from '@chakra-ui/react';
import { keyframes } from '@emotion/react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { FaArrowRight, FaClock, FaTimes } from 'react-icons/fa';
import { Link } from '@i18n/navigation';
import {
  COLORS,
  bodyFont,
  displayFont,
  pixelFont,
} from '@components/Hubs/RestockReview/reviewTheme';

const DISMISS_STORAGE_KEY = 'itemdb-review-2026-item-promo-dismissed';

const pulseDot = keyframes`
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.45); opacity: 0.45; }
`;

const dismissListeners = new Set<() => void>();

function subscribeDismiss(listener: () => void) {
  dismissListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === DISMISS_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    dismissListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getDismissSnapshot() {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getDismissServerSnapshot() {
  return false;
}

function dismissPromo() {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
  } catch {}
  window.umami?.track('item-review-promo-dismiss');
  dismissListeners.forEach((listener) => listener());
}

function formatCompactCountdown(diffMs: number) {
  const s = Math.max(0, Math.floor(diffMs / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}m`;
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export type ItemReviewPromoStamp = {
  name: string;
  image: string;
};

export type ItemReviewPromoLabels = {
  eyebrowPrelaunch: string;
  eyebrowLive: string;
  headlinePrelaunch: string;
  headlineLive: string;
  ctaPrelaunch: string;
  ctaLive: string;
  dismiss: string;
};

type ItemReviewPromoCardProps = {
  year: number;
  href: string;
  initialNowMs: number;
  launchAtMs: number;
  stamps: ItemReviewPromoStamp[];
  labels: ItemReviewPromoLabels;
};

export function ItemReviewPromoCard({
  year,
  href,
  initialNowMs,
  launchAtMs,
  stamps,
  labels,
}: ItemReviewPromoCardProps) {
  const dismissed = useSyncExternalStore(
    subscribeDismiss,
    getDismissSnapshot,
    getDismissServerSnapshot
  );
  const [nowMs, setNowMs] = useState(initialNowMs);

  const isLive = nowMs >= launchAtMs;

  useEffect(() => {
    if (isLive) return;
    const sync = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearTimeout(sync);
      window.clearInterval(interval);
    };
  }, [isLive]);

  if (dismissed) return null;

  const phase = isLive ? 'live' : 'prelaunch';
  const eyebrow = isLive ? labels.eyebrowLive : labels.eyebrowPrelaunch;
  const headline = isLive ? labels.headlineLive : labels.headlinePrelaunch;
  const cta = isLive ? labels.ctaLive : labels.ctaPrelaunch;
  const countdown = formatCompactCountdown(launchAtMs - nowMs);

  return (
    <Box
      className={bodyFont.className}
      position="relative"
      w="100%"
      borderRadius="14px"
      bg={COLORS.cream}
      color={COLORS.ink}
      border={`2px solid ${COLORS.ink}`}
      boxShadow="0 8px 22px rgba(0, 0, 0, 0.34)"
      overflow="hidden"
    >
      <Box p="11px 13px 10px">
        <Flex align="center" justify="space-between" mb="6px" gap={2}>
          <Flex
            align="center"
            gap="5px"
            px="6px"
            py="2px"
            borderRadius="5px"
            bg={COLORS.ink}
            color={COLORS.lime}
          >
            <Box
              w="5px"
              h="5px"
              borderRadius="full"
              bg={COLORS.lime}
              animation={`${pulseDot} 2s ease-in-out infinite`}
              _motionReduce={{ animation: 'none' }}
            />
            <Text className={pixelFont.className} fontSize="8.5px" lineHeight={1}>
              {eyebrow}
            </Text>
          </Flex>
          <chakra.button
            type="button"
            aria-label={labels.dismiss}
            onClick={dismissPromo}
            w="20px"
            h="20px"
            display="flex"
            alignItems="center"
            justifyContent="center"
            borderRadius="full"
            bg="transparent"
            border="0"
            color={COLORS.mutedDark}
            cursor="pointer"
            flexShrink={0}
            _hover={{ bg: 'rgba(15, 31, 24, 0.1)', color: COLORS.ink }}
          >
            <FaTimes size={9} />
          </chakra.button>
        </Flex>

        <Text
          className={displayFont.className}
          fontWeight={800}
          fontSize="17px"
          lineHeight="1.15"
          letterSpacing="-0.02em"
        >
          {headline}{' '}
          <Box as="span" bg={COLORS.lime} px="4px" borderRadius="4px">
            {year}
          </Box>
        </Text>
      </Box>

      {/* Perforated ticket divider */}
      <Box borderTop="1.5px dashed rgba(15, 31, 24, 0.24)" mx="11px" />

      {/* Compact ticket stub footer */}
      <Flex
        align="center"
        justify="space-between"
        gap={2}
        px="13px"
        py="9px"
        bg="rgba(15, 31, 24, 0.045)"
      >
        {!isLive ? (
          <Flex align="center" gap="5px" color={COLORS.forest}>
            <FaClock size={10} />
            <Text
              className={pixelFont.className}
              fontSize="9.5px"
              color={COLORS.ink}
              fontVariantNumeric="tabular-nums"
            >
              {countdown}
            </Text>
          </Flex>
        ) : (
          <Flex align="center">
            {stamps.map((stamp, idx) => (
              <Box
                key={stamp.name}
                w="26px"
                h="26px"
                borderRadius="6px"
                bg="white"
                border={`1.5px solid ${COLORS.ink}`}
                p="2px"
                ml={idx === 0 ? 0 : '-6px'}
                transform={idx === 1 ? 'rotate(4deg)' : 'rotate(-3deg)'}
              >
                <Image
                  src={stamp.image}
                  alt={stamp.name}
                  w="100%"
                  h="100%"
                  objectFit="contain"
                  loading="lazy"
                />
              </Box>
            ))}
          </Flex>
        )}

        <Link
          href={href}
          prefetch={false}
          data-umami-event="item-review-promo-open"
          data-umami-event-phase={phase}
          style={{ textDecoration: 'none' }}
        >
          <Flex
            align="center"
            gap="6px"
            px="11px"
            py="6px"
            borderRadius="999px"
            bg={COLORS.ink}
            color={COLORS.lime}
            fontWeight={800}
            fontSize="12px"
            whiteSpace="nowrap"
            transition="transform 0.12s ease"
            _hover={{ transform: 'translateY(-1px)' }}
            _active={{ transform: 'translateY(1px)' }}
          >
            <Text>{cta}</Text>
            <FaArrowRight size={9} />
          </Flex>
        </Link>
      </Flex>
    </Box>
  );
}
