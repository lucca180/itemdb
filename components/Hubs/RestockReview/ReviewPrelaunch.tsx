'use client';

import { Box, Flex, Grid, Image, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { FaCheck, FaChevronRight, FaLock } from 'react-icons/fa';
import { useRouter } from '@i18n/navigation';
import {
  COLORS,
  bodyFont,
  displayFont,
  pixelFont,
} from '@components/Hubs/RestockReview/reviewTheme';
import {
  DEFAULT_RESTOCK_SHOPKEEPER,
  REVIEW_LAUNCH_AT_MS,
  REVIEW_TYPE_ART_STRIP,
  REVIEW_YEAR,
  RISE_IN_ANIMATION,
} from '@components/Hubs/RestockReview/reviewLandingShared';
import {
  REVIEW_2026_POLL_OPTIONS,
  Review2026PollOptionId,
  Review2026PollResponse,
  isValidReview2026PollOption,
} from '@utils/review2026Poll';

const LOGO = '/logo_icon.svg';
const POLL_STORAGE_KEY = 'itemdb-review-2026-auction-poll';
/** Waits a bit past zero before reloading, in case the server clock is slightly behind. */
const LAUNCH_REFRESH_DELAY_MS = 2000;

const pad2 = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

const computeCountdown = (targetMs: number, nowMs: number) => {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    days: pad2(days),
    hours: pad2(hours),
    minutes: pad2(minutes),
    seconds: pad2(seconds),
  };
};

const AuctionPollCard = ({ year }: { year: number }) => {
  const t = useTranslations('ReviewLanding');
  const [picked, setPicked] = useState<Review2026PollOptionId | null>(null);
  const [results, setResults] = useState<Review2026PollResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const saved =
      typeof window !== 'undefined' ? window.localStorage.getItem(POLL_STORAGE_KEY) : null;
    if (!isValidReview2026PollOption(saved)) return;

    fetch('/api/review-2026/poll', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<Review2026PollResponse>) : null))
      .then((data) => {
        if (!active) return;
        if (!data || data.total === 0 || data.counts[saved] === 0) {
          window.localStorage.removeItem(POLL_STORAGE_KEY);
          return;
        }
        setPicked(saved);
        setResults(data);
      })
      .catch(() => {
        if (!active) return;
        window.localStorage.removeItem(POLL_STORAGE_KEY);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleVote = async (option: Review2026PollOptionId) => {
    if (submitting || picked) return;
    setSubmitting(true);

    try {
      const res = await fetch('/api/review-2026/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ option }),
      });

      if (!res.ok) return;
      const data = (await res.json()) as Review2026PollResponse;
      if (data.total === 0) return;

      window.localStorage.setItem(POLL_STORAGE_KEY, option);
      setResults(data);
      setPicked(option);
    } catch {
      // keep unvoted so the user can retry if the request fails
    } finally {
      setSubmitting(false);
    }
  };

  const total = results?.total ?? (picked ? 1 : 0);
  const pickedCount = picked ? (results?.counts[picked] ?? 1) : 0;
  const pickedPct = total > 0 ? Math.round((pickedCount / total) * 100) : 100;

  return (
    <Flex
      direction="column"
      gap="12px"
      p={{ base: '16px', lg: '20px 22px' }}
      maxW="600px"
      borderRadius="20px"
      bg={COLORS.ink}
      color={COLORS.cream}
      border={`2.5px solid ${COLORS.ink}`}
      boxShadow={`6px 6px 0 ${COLORS.lime}`}
    >
      <Flex direction="column" gap="4px">
        <Text
          className={pixelFont.className}
          fontSize="10px"
          letterSpacing="0.08em"
          color={COLORS.lime}
        >
          {t('poll-eyebrow')}
        </Text>
        <Text
          className={displayFont.className}
          fontWeight={800}
          fontSize={{ base: '18px', lg: '21px' }}
          lineHeight="1.15"
        >
          {t('poll-question', { year })}
        </Text>
      </Flex>

      <Flex direction="column" gap="8px">
        {REVIEW_2026_POLL_OPTIONS.map((option) => {
          const isMine = picked === option.id;
          const count = results?.counts[option.id] ?? (isMine ? 1 : 0);
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;

          if (!picked) {
            return (
              <Flex
                key={option.id}
                as="button"
                align="center"
                justify="space-between"
                gap="12px"
                p="8px 12px 8px 8px"
                borderRadius="12px"
                bg="rgba(243, 240, 230, 0.06)"
                border="1.5px solid rgba(243, 240, 230, 0.16)"
                textAlign="left"
                cursor={submitting ? 'wait' : 'pointer'}
                transition="all 0.14s"
                _hover={{
                  bg: 'rgba(210, 255, 114, 0.14)',
                  borderColor: COLORS.lime,
                  transform: 'translateX(3px)',
                }}
                onClick={() => handleVote(option.id)}
              >
                <Flex align="center" gap="10px" minW={0}>
                  <Image
                    src={option.image}
                    alt={option.name}
                    w="34px"
                    h="34px"
                    borderRadius="8px"
                    bg={COLORS.cream}
                    p="2px"
                    flexShrink={0}
                  />
                  <Text fontSize="14px" fontWeight={700} color={COLORS.cream} truncate>
                    {option.name}
                  </Text>
                </Flex>
                <Box color={COLORS.lime} flexShrink={0} opacity={0.85}>
                  <FaChevronRight size={11} />
                </Box>
              </Flex>
            );
          }

          return (
            <Box
              key={option.id}
              position="relative"
              borderRadius="12px"
              overflow="hidden"
              bg="rgba(243, 240, 230, 0.06)"
              border={`1.5px solid ${isMine ? COLORS.lime : 'rgba(243, 240, 230, 0.12)'}`}
            >
              <Box
                position="absolute"
                top="0"
                bottom="0"
                left="0"
                w={`${pct}%`}
                bg={isMine ? 'rgba(210, 255, 114, 0.22)' : 'rgba(243, 240, 230, 0.09)'}
                transition="width 0.45s cubic-bezier(0.22, 1, 0.36, 1)"
              />
              <Flex
                position="relative"
                zIndex={1}
                align="center"
                justify="space-between"
                gap="10px"
                p="7px 12px 7px 8px"
              >
                <Flex align="center" gap="10px" minW={0}>
                  <Image
                    src={option.image}
                    alt={option.name}
                    w="32px"
                    h="32px"
                    borderRadius="8px"
                    bg={COLORS.cream}
                    p="2px"
                    flexShrink={0}
                  />
                  <Text
                    fontSize="14px"
                    fontWeight={isMine ? 800 : 500}
                    color={isMine ? COLORS.lime : COLORS.cream}
                    truncate
                  >
                    {option.name}
                  </Text>
                  {isMine && (
                    <Box color={COLORS.lime} flexShrink={0}>
                      <FaCheck size={11} />
                    </Box>
                  )}
                </Flex>
                <Text
                  fontSize="13px"
                  fontWeight={800}
                  color={isMine ? COLORS.lime : COLORS.muted}
                  fontVariantNumeric="tabular-nums"
                  flexShrink={0}
                >
                  {pct}%
                </Text>
              </Flex>
            </Box>
          );
        })}
      </Flex>

      {picked && (
        <Flex direction="column" gap="2px" pt="6px" borderTop="1px solid rgba(243, 240, 230, 0.14)">
          <Text
            className={displayFont.className}
            fontWeight={800}
            fontSize="17px"
            color={COLORS.lime}
          >
            {total <= 1 ? t('poll-first-vote') : t('poll-agree', { pct: pickedPct })}
          </Text>
          <Text fontSize="12px" color={COLORS.muted}>
            {t('poll-footnote', { count: total })}
          </Text>
        </Flex>
      )}
    </Flex>
  );
};

type ReviewPrelaunchProps = {
  year?: number;
  /** Server render timestamp so SSR & hydration match before live ticking starts. */
  initialNowMs: number;
  launchAtMs?: number;
};

export const ReviewPrelaunch = ({
  year = REVIEW_YEAR,
  initialNowMs,
  launchAtMs = REVIEW_LAUNCH_AT_MS,
}: ReviewPrelaunchProps) => {
  const t = useTranslations('ReviewLanding');
  const router = useRouter();
  const [nowMs, setNowMs] = useState(initialNowMs);

  useEffect(() => {
    // ticks on the server clock, since the server decides when the Review goes live
    const offset = initialNowMs - Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now() + offset;
      setNowMs(now);
      // reloads the page once the countdown is over, so the server renders the live Review; not
      // when it was rendered after the launch (admin preview), or it would reload forever
      if (initialNowMs < launchAtMs && now >= launchAtMs + LAUNCH_REFRESH_DELAY_MS) {
        window.clearInterval(timer);
        router.refresh();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [initialNowMs, launchAtMs, router]);

  const countdown = computeCountdown(launchAtMs, nowMs);

  const units = [
    { value: countdown.days, label: t('days-label') },
    { value: countdown.hours, label: t('hours-label') },
    { value: countdown.minutes, label: t('minutes-label') },
    { value: countdown.seconds, label: t('seconds-label') },
  ];

  return (
    <Box className={bodyFont.className} mb="-24px">
      <Flex
        w="100vw"
        ml="calc(50% - 50vw)"
        minH={{ base: 'calc(100vh - 130px)', md: 'calc(100vh - 142px)' }}
        direction="column"
        justify="space-between"
        bg={COLORS.cream}
        color={COLORS.ink}
        borderTop={`3px solid ${COLORS.ink}`}
        position="relative"
        overflow="hidden"
      >
        {/* Graphic poster dot-grid and corner accents */}
        <Box
          position="absolute"
          inset="0"
          opacity={0.18}
          backgroundImage="radial-gradient(rgba(15, 31, 24, 0.35) 1px, transparent 1px)"
          backgroundSize="24px 24px"
          pointerEvents="none"
        />
        <Box
          position="absolute"
          top="-140px"
          right="-120px"
          w={{ base: '320px', lg: '560px' }}
          h={{ base: '320px', lg: '560px' }}
          borderRadius="50%"
          bg="rgba(210, 255, 114, 0.55)"
          pointerEvents="none"
        />
        <Box
          position="absolute"
          bottom="-160px"
          left="-120px"
          w={{ base: '260px', lg: '440px' }}
          h={{ base: '260px', lg: '440px' }}
          borderRadius="50%"
          bg="rgba(210, 255, 114, 0.35)"
          pointerEvents="none"
        />

        {/* Top editorial rule bar */}
        <Flex
          w="100%"
          maxW="1360px"
          mx="auto"
          px={{ base: '20px', md: '44px', xl: '64px' }}
          pt={{ base: '20px', md: '24px' }}
          pb="14px"
          align="center"
          justify="space-between"
          gap="12px"
          wrap="wrap"
          borderBottom="2px solid rgba(15, 31, 24, 0.14)"
          position="relative"
          zIndex={2}
        >
          <Flex
            align="center"
            gap="8px"
            px="12px"
            py="6px"
            borderRadius="8px"
            bg={COLORS.ink}
            color={COLORS.lime}
          >
            <Image src={LOGO} alt="" w="18px" h="18px" />
            <Text className={pixelFont.className} fontSize="11px" letterSpacing="0.06em">
              {t('brand', { year })}
            </Text>
          </Flex>

          <Flex align="center" gap="8px">
            <Box
              w="8px"
              h="8px"
              borderRadius="50%"
              bg={COLORS.forest}
              animation="pulse"
              _motionReduce={{ animation: 'none' }}
            />
            <Text
              className={pixelFont.className}
              fontSize="11px"
              letterSpacing="0.08em"
              color={COLORS.forest}
            >
              {t('crunching-badge', { year })}
            </Text>
          </Flex>

          <Text
            className={pixelFont.className}
            fontSize="11px"
            color={COLORS.ink}
            bg={COLORS.lime}
            border={`2px solid ${COLORS.ink}`}
            px="12px"
            py="4px"
            borderRadius="999px"
          >
            {t('launch-date-badge', { year })}
          </Text>
        </Flex>

        {/* Main split stage */}
        <Flex
          {...RISE_IN_ANIMATION}
          flex="1"
          align="center"
          w="100%"
          maxW="1360px"
          mx="auto"
          px={{ base: '20px', md: '44px', xl: '64px' }}
          py={{ base: '28px', md: '36px' }}
          position="relative"
          zIndex={2}
        >
          <Grid
            templateColumns={{ base: '1fr', md: '1.18fr 0.82fr' }}
            gap={{ base: '36px', md: '48px', xl: '72px' }}
            alignItems="center"
            w="100%"
          >
            {/* Left poster column with countdown + auction poll */}
            <Flex direction="column" gap={{ base: '16px', lg: '20px' }}>
              <Flex direction="column" gap="4px">
                <Text
                  className={displayFont.className}
                  fontWeight={800}
                  fontSize={{ base: '50px', sm: '68px', lg: '86px', xl: '96px' }}
                  lineHeight="0.86"
                  letterSpacing="-0.045em"
                >
                  {t('hero-title')}
                </Text>
                <Flex align="center" gap="14px" wrap="wrap">
                  <Box
                    display="inline-flex"
                    px={{ base: '16px', lg: '22px' }}
                    py="4px"
                    borderRadius={{ base: '14px', lg: '18px' }}
                    bg={COLORS.lime}
                    border={`3px solid ${COLORS.ink}`}
                    boxShadow={`6px 6px 0 ${COLORS.ink}`}
                    transform="rotate(-1.5deg)"
                  >
                    <Text
                      className={displayFont.className}
                      fontWeight={800}
                      fontSize={{ base: '50px', sm: '68px', lg: '86px', xl: '96px' }}
                      lineHeight="0.9"
                      letterSpacing="-0.045em"
                    >
                      {year}
                    </Text>
                  </Box>

                  <Text
                    className={displayFont.className}
                    fontWeight={800}
                    fontSize={{ base: '20px', lg: '26px' }}
                    lineHeight="1.05"
                    maxW="250px"
                    color={COLORS.forest}
                  >
                    {t('hype-headline')}
                  </Text>
                </Flex>
              </Flex>

              {/* Chunky brutalist countdown tiles */}
              <Grid
                templateColumns="repeat(4, minmax(0, 1fr))"
                gap={{ base: '8px', sm: '12px' }}
                maxW="520px"
              >
                {units.map((unit) => (
                  <Flex
                    key={unit.label}
                    direction="column"
                    align="center"
                    justify="center"
                    py={{ base: '10px', lg: '14px' }}
                    px="8px"
                    borderRadius="16px"
                    bg={COLORS.ink}
                    color={COLORS.lime}
                    border={`2.5px solid ${COLORS.ink}`}
                    boxShadow={`5px 5px 0 ${COLORS.lime}`}
                  >
                    <Text
                      className={displayFont.className}
                      fontWeight={800}
                      fontSize={{ base: '28px', sm: '38px', lg: '44px' }}
                      lineHeight="0.95"
                      fontVariantNumeric="tabular-nums"
                    >
                      {unit.value}
                    </Text>
                    <Text
                      className={pixelFont.className}
                      fontSize={{ base: '9px', sm: '10px' }}
                      color={COLORS.cream}
                      mt="5px"
                      opacity={0.85}
                    >
                      {unit.label}
                    </Text>
                  </Flex>
                ))}
              </Grid>

              <Text
                fontSize={{ base: '15px', md: '16px', xl: '17px' }}
                lineHeight="1.46"
                color={COLORS.mutedDark}
                maxW="580px"
              >
                {t('hype-sub', { year })}
              </Text>

              {/* Interactive Auction House mini-poll */}
              <AuctionPollCard year={year} />
            </Flex>

            {/* Right classified 9:16 embargo card */}
            <Flex direction="column" align="center" justify="center">
              <Box position="relative" flexShrink={0}>
                <Box
                  display={{ base: 'none', md: 'block' }}
                  position="absolute"
                  inset="10px -14px -10px 14px"
                  borderRadius="26px"
                  border={`3px solid ${COLORS.ink}`}
                  bg={COLORS.lime}
                  transform="rotate(4.5deg)"
                  pointerEvents="none"
                />

                <Flex
                  direction="column"
                  w={{ base: '272px', sm: '300px', lg: '332px', xl: '360px' }}
                  h={{ base: '470px', sm: '515px', lg: '560px', xl: '605px' }}
                  p={{ base: '16px', lg: '20px' }}
                  borderRadius="26px"
                  border={`3px solid ${COLORS.ink}`}
                  bg={COLORS.ink}
                  color={COLORS.cream}
                  boxShadow={`10px 10px 0 ${COLORS.ink}`}
                  transform={{ base: 'none', md: 'rotate(-2deg)' }}
                  position="relative"
                  zIndex={1}
                  overflow="hidden"
                >
                  <Grid
                    position="absolute"
                    inset="0"
                    templateColumns="repeat(2, 1fr)"
                    templateRows="repeat(3, 1fr)"
                    opacity={0.32}
                    filter="blur(10px) saturate(1.1)"
                    transform="scale(1.12)"
                    pointerEvents="none"
                  >
                    {[
                      ...REVIEW_TYPE_ART_STRIP,
                      DEFAULT_RESTOCK_SHOPKEEPER,
                      REVIEW_TYPE_ART_STRIP[1],
                    ].map((src, i) => (
                      <Image
                        key={`${src}-${i}`}
                        src={src}
                        alt=""
                        w="100%"
                        h="100%"
                        objectFit="cover"
                      />
                    ))}
                  </Grid>
                  <Box
                    position="absolute"
                    inset="0"
                    bg="linear-gradient(180deg, rgba(15,31,24,0.72) 0%, rgba(15,31,24,0.88) 100%)"
                    pointerEvents="none"
                  />

                  <Flex gap="4px" w="100%" mb="14px" position="relative" zIndex={2}>
                    {Array.from({ length: 6 }, (_, i) => (
                      <Box
                        key={i}
                        flex="1"
                        h="3px"
                        borderRadius="2px"
                        bg="rgba(243, 240, 230, 0.22)"
                      />
                    ))}
                  </Flex>

                  <Flex align="center" justify="space-between" position="relative" zIndex={2}>
                    <Flex align="center" gap="8px">
                      <Image src={LOGO} alt="" w="20px" h="20px" />
                      <Text className={pixelFont.className} fontSize="11px" color={COLORS.lime}>
                        {t('card-locked-brand', { year })}
                      </Text>
                    </Flex>
                    <Text className={pixelFont.className} fontSize="10px" color={COLORS.muted}>
                      {t('card-locked')}
                    </Text>
                  </Flex>

                  <Flex
                    flex="1"
                    direction="column"
                    align="center"
                    justify="center"
                    textAlign="center"
                    gap="16px"
                    position="relative"
                    zIndex={2}
                  >
                    <Flex
                      w="82px"
                      h="82px"
                      borderRadius="24px"
                      bg="rgba(210, 255, 114, 0.14)"
                      border={`2.5px solid ${COLORS.lime}`}
                      color={COLORS.lime}
                      align="center"
                      justify="center"
                      boxShadow="0 0 38px rgba(210, 255, 114, 0.28)"
                    >
                      <FaLock size={28} />
                    </Flex>

                    <Flex
                      w="130%"
                      py="9px"
                      bg={COLORS.lime}
                      color={COLORS.ink}
                      borderTop={`2.5px solid ${COLORS.ink}`}
                      borderBottom={`2.5px solid ${COLORS.ink}`}
                      justify="center"
                      transform="rotate(-6deg)"
                      boxShadow="0 8px 24px rgba(0, 0, 0, 0.45)"
                    >
                      <Text
                        className={pixelFont.className}
                        fontSize="11px"
                        letterSpacing="0.08em"
                        whiteSpace="nowrap"
                      >
                        {t('classified-tape')}
                      </Text>
                    </Flex>

                    <Flex direction="column" gap="6px" px="6px" mt="4px">
                      <Text
                        className={displayFont.className}
                        fontWeight={800}
                        fontSize={{ base: '30px', lg: '34px' }}
                        lineHeight="0.96"
                      >
                        {t('classified-title', { year })}
                      </Text>
                      <Text fontSize="13px" lineHeight="1.45" color={COLORS.muted}>
                        {t('classified-sub')}
                      </Text>
                    </Flex>
                  </Flex>

                  <Flex
                    position="relative"
                    zIndex={2}
                    justify="center"
                    py="11px"
                    px="14px"
                    borderRadius="999px"
                    bg="rgba(243, 240, 230, 0.1)"
                    border="1px solid rgba(210, 255, 114, 0.28)"
                  >
                    <Text fontSize="12px" fontWeight={700} color={COLORS.lime} textAlign="center">
                      {t('classified-footnote')}
                    </Text>
                  </Flex>
                </Flex>
              </Box>
            </Flex>
          </Grid>
        </Flex>
      </Flex>
    </Box>
  );
};
