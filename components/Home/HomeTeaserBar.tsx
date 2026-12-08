'use client';

import { Box, Flex, Text, chakra } from '@chakra-ui/react';
import { keyframes } from '@emotion/react';
import { Bricolage_Grotesque, Silkscreen } from 'next/font/google';
import { useEffect, useState } from 'react';
import { FaArrowRight } from 'react-icons/fa';
import { Link } from '@i18n/navigation';
import type { HomeTeaserSnapshot } from '@utils/homeTeaser';

const displayFont = Bricolage_Grotesque({ subsets: ['latin'], weight: ['800'] });
const pixelFont = Silkscreen({ subsets: ['latin'], weight: '400' });

const TEASER_COLORS = {
  ink: '#0F1F18',
  cream: '#F3F0E6',
  lime: '#D2FF72',
  forest: '#2E5A3F',
};

const redactFlash = keyframes`
  0%, 100% { opacity: 1; transform: scaleY(1); }
  40% { opacity: 0.35; transform: scaleY(0.84); }
`;

function formatCountdown(diffMs: number, compact: boolean) {
  const s = Math.max(0, Math.floor(diffMs / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (x: number) => String(x).padStart(2, '0');
  if (compact) {
    if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}m`;
    return `${pad(h)}:${pad(m)}:${pad(sec)}`;
  }
  if (d > 0) return `${d}d ${pad(h)}:${pad(m)}:${pad(sec)}`;
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

type HomeTeaserBarProps = {
  snapshot: HomeTeaserSnapshot;
};

/**
 * Editorial redacted countdown bar rendered above the Home hero logo.
 * Receives only server-masked `slots` so unrevealed characters never ship in the client bundle.
 */
export function HomeTeaserBar({ snapshot }: HomeTeaserBarProps) {
  const [nowMs, setNowMs] = useState(snapshot.initialNowMs);
  const [flashNonce, setFlashNonce] = useState(0);

  useEffect(() => {
    const syncTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearTimeout(syncTimer);
      window.clearInterval(interval);
    };
  }, []);

  const remainingMs = Math.max(0, snapshot.targetMs - nowMs);
  const span = Math.max(1, snapshot.targetMs - snapshot.startMs);
  const progressPct = Math.max(0, Math.min(100, ((nowMs - snapshot.startMs) / span) * 100));
  const isRevealed = snapshot.phase === 'revealed' && !!snapshot.href;

  const barSurface = (
    <Flex
      position="relative"
      overflow="hidden"
      display="inline-flex"
      alignItems="center"
      justifyContent="space-between"
      gap={{ base: '10px', sm: '18px' }}
      px={{ base: '14px', sm: '20px' }}
      h={{ base: '44px', sm: '48px' }}
      borderRadius="10px"
      bg={TEASER_COLORS.cream}
      color={TEASER_COLORS.ink}
      border={`2px solid ${TEASER_COLORS.ink}`}
      boxShadow="0 10px 26px rgba(0, 0, 0, 0.36)"
      cursor="pointer"
      transition="transform 0.08s ease"
      _hover={{ transform: 'translateY(-1px)' }}
      _active={{ transform: 'translateY(1px)' }}
      maxW="100%"
    >
      {/* Redacted / revealed characters */}
      <Flex align="center" gap={{ base: '3px', sm: '5px' }}>
        {snapshot.slots.map((slot, idx) => {
          if (slot === ' ') return <Box key={idx} w={{ base: '7px', sm: '12px' }} />;
          if (slot !== null) {
            return (
              <Text
                key={idx}
                className={displayFont.className}
                fontWeight={800}
                fontSize={{ base: '15px', sm: '19px' }}
                lineHeight={1}
                color={TEASER_COLORS.ink}
              >
                {slot}
              </Text>
            );
          }
          return (
            <Box
              key={`${idx}-${flashNonce}`}
              w={{ base: '12px', sm: '15px' }}
              h={{ base: '16px', sm: '20px' }}
              borderRadius="3px"
              bg={TEASER_COLORS.ink}
              animation={
                flashNonce > 0 ? `${redactFlash} 0.24s ease ${(idx % 4) * 35}ms` : undefined
              }
            />
          );
        })}
      </Flex>

      {/* Live countdown pill */}
      <Flex
        align="center"
        gap="6px"
        px={{ base: '8px', sm: '10px' }}
        py="4px"
        borderRadius="6px"
        bg={TEASER_COLORS.ink}
        color={TEASER_COLORS.lime}
        flexShrink={0}
      >
        <Text
          display={{ base: 'inline', sm: 'none' }}
          className={pixelFont.className}
          fontSize="9px"
          lineHeight={1}
          fontVariantNumeric="tabular-nums"
          whiteSpace="nowrap"
        >
          {formatCountdown(remainingMs, true)}
        </Text>
        <Text
          display={{ base: 'none', sm: 'inline' }}
          className={pixelFont.className}
          fontSize="11px"
          lineHeight={1}
          fontVariantNumeric="tabular-nums"
          whiteSpace="nowrap"
        >
          {formatCountdown(remainingMs, false)}
        </Text>
        {isRevealed && <FaArrowRight size={10} />}
      </Flex>

      {/* Bottom 3px progress hairline */}
      <Box position="absolute" bottom="0" left="0" right="0" h="3px" bg="rgba(15, 31, 24, 0.14)">
        <Box
          h="100%"
          w={`${progressPct}%`}
          bg={isRevealed ? TEASER_COLORS.ink : TEASER_COLORS.forest}
          transition="width 0.35s linear"
        />
      </Box>
    </Flex>
  );

  return (
    <Flex
      w="100%"
      justify="center"
      mt={{ base: '-30px', md: '-32px' }}
      mb={{ base: '12px', md: '14px' }}
    >
      {isRevealed && snapshot.href ? (
        <Link
          href={snapshot.href}
          data-umami-event="home-teaser-open"
          style={{ textDecoration: 'none', display: 'inline-flex', maxWidth: '100%' }}
        >
          {barSurface}
        </Link>
      ) : (
        <chakra.button
          type="button"
          onClick={() => setFlashNonce((n) => n + 1)}
          data-umami-event="home-teaser-click"
          bg="transparent"
          border="0"
          p={0}
          display="inline-flex"
          maxW="100%"
          aria-label="Countdown"
        >
          {barSurface}
        </chakra.button>
      )}
    </Flex>
  );
}
