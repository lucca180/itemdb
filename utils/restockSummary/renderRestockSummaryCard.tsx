// Production next/og (Satori) PNG renderer for Restock Dashboard shareable Summary cards.
/* eslint-disable @next/next/no-img-element */
import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { ImageResponse } from 'next/og';
import { getShopkeeperImage, restockShopInfo } from '@utils/utils';
import type {
  RestockSummaryItem,
  RestockSummaryStyle,
} from '@app/[locale]/restock/dashboard/types';

export const RESTOCK_SUMMARY_STYLES: readonly RestockSummaryStyle[] = [
  'stamps',
  'shopkeeper',
  'wide',
  'receipt',
] as const;

export type RenderRestockSummaryInput = {
  style: RestockSummaryStyle;
  locale: 'en' | 'pt';
  username: string | null;
  periodLabel: string;
  periodShort: string;
  estProfit: number | null;
  estRevenue: number;
  itemsBought: number;
  totalClicks: number;
  totalRefreshes: number;
  durationMs: number;
  fastestBuyMs: number | null;
  favoriteShopId: number;
  lostCount: number;
  lostValue: number;
  hideMisses: boolean;
  hottestBought: RestockSummaryItem[];
};

const COLORS = {
  ink: '#0F1F18',
  panel: '#1B3328',
  lime: '#D2FF72',
  cream: '#F3F0E6',
  muted: '#C9C5B8',
  mutedDark: '#4A5A52',
  forest: '#2E5A3F',
} as const;

const COPY = {
  en: {
    brand: 'RESTOCK SUMMARY',
    estProfit: 'ESTIMATED PROFIT',
    estRevenue: 'ESTIMATED REVENUE',
    hottestBuys: 'HOTTEST BUYS',
    itemsBought: 'Items bought',
    timeRestocking: 'Time restocking',
    fastestBuy: 'Fastest buy',
    fastestShort: 'Fastest',
    winRate: 'Win rate',
    timeShort: 'Time',
    topShop: 'Top shop',
    bought: 'Bought',
    itemsUnit: 'items',
    itemsCaps: 'ITEMS',
    refreshes: 'refreshes',
    gotAway: (count: number) => `Got away (${count})`,
    unknownShop: 'Unknown Shop',
  },
  pt: {
    brand: 'RESUMO DE RESTOCK',
    estProfit: 'LUCRO ESTIMADO',
    estRevenue: 'RECEITA ESTIMADA',
    hottestBuys: 'MELHORES COMPRAS',
    itemsBought: 'Itens comprados',
    timeRestocking: 'Tempo restocando',
    fastestBuy: 'Mais rápida',
    fastestShort: 'Mais rápida',
    winRate: 'Aproveitamento',
    timeShort: 'Tempo',
    topShop: 'Loja favorita',
    bought: 'Comprados',
    itemsUnit: 'itens',
    itemsCaps: 'ITENS',
    refreshes: 'atualizações',
    gotAway: (count: number) => `Escapou (${count})`,
    unknownShop: 'Loja desconhecida',
  },
} as const;

type SatoriFonts = NonNullable<
  NonNullable<ConstructorParameters<typeof ImageResponse>[1]>['fonts']
>;
type SatoriFont = SatoriFonts[number];

const IMAGE_ID_RE = /^[a-zA-Z0-9_-]+$/;

const publicFile = (...segments: string[]) =>
  readFile(path.join(process.cwd(), 'public', ...segments));

async function fetchGoogleFontTtf(family: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&display=swap`;
    const cssRes = await fetch(cssUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1',
      },
    });
    if (!cssRes.ok) return null;
    const css = await cssRes.text();
    const match = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]?(?:truetype|opentype)['"]?\)/i);
    if (!match?.[1]) return null;
    const fontRes = await fetch(match[1]);
    if (!fontRes.ok) return null;
    return await fontRes.arrayBuffer();
  } catch (err) {
    console.error(`[restock-summary] failed to fetch Google font ${family} ${weight}`, err);
    return null;
  }
}

let fontsCache: Promise<SatoriFont[]> | null = null;
function getSummaryFonts(): Promise<SatoriFont[]> {
  return (fontsCache ??= (async () => {
    const [silkscreen, bricolage800, bricolage500, dmSans400, dmSans500, dmSans700] =
      await Promise.all([
        publicFile('fonts', 'Silkscreen-Regular.ttf'),
        fetchGoogleFontTtf('Bricolage Grotesque', 800),
        fetchGoogleFontTtf('Bricolage Grotesque', 500),
        fetchGoogleFontTtf('DM Sans', 400),
        fetchGoogleFontTtf('DM Sans', 500),
        fetchGoogleFontTtf('DM Sans', 700),
      ]);

    const fonts: SatoriFont[] = [
      { name: 'Silkscreen', data: silkscreen, weight: 400, style: 'normal' },
    ];

    if (bricolage800) {
      fonts.push({ name: 'Bricolage', data: bricolage800, weight: 800, style: 'normal' });
    }
    if (bricolage500) {
      fonts.push({ name: 'Bricolage', data: bricolage500, weight: 500, style: 'normal' });
    }
    if (dmSans400) {
      fonts.push({ name: 'DMSans', data: dmSans400, weight: 400, style: 'normal' });
    }
    if (dmSans500) {
      fonts.push({ name: 'DMSans', data: dmSans500, weight: 500, style: 'normal' });
    }
    if (dmSans700) {
      fonts.push({ name: 'DMSans', data: dmSans700, weight: 700, style: 'normal' });
    }

    if (!bricolage800 || !dmSans400) {
      fontsCache = null;
    }

    return fonts;
  })());
}

let logoCache: Promise<string> | null = null;
function getLogoUri(): Promise<string> {
  return (logoCache ??= publicFile('logo_icon.svg').then(
    (svg) => `data:image/svg+xml;base64,${svg.toString('base64')}`
  ));
}

// Small bounded LRU-like cache for converted PNG data URIs (Satori cannot draw GIFs directly).
const IMAGE_CACHE_MAX = 400;
const imageUriCache = new Map<string, Promise<string | null>>();

function getImagePngUri(
  urls: string[],
  targetW?: number,
  targetH?: number
): Promise<string | null> {
  const key = `${urls[0]}|${targetW ?? 0}x${targetH ?? 0}`;
  const existing = imageUriCache.get(key);
  if (existing) return existing;

  const task = (async () => {
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        const img = await loadImage(buf);
        const w = targetW ?? img.width;
        const h = targetH ?? img.height;
        const canvas = createCanvas(w, h);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        return `data:image/png;base64,${canvas.toBuffer('image/png').toString('base64')}`;
      } catch (err) {
        console.error(`[restock-summary] failed to load image ${url}`, err);
      }
    }
    imageUriCache.delete(key);
    return null;
  })();

  if (imageUriCache.size >= IMAGE_CACHE_MAX) {
    const oldest = imageUriCache.keys().next().value;
    if (oldest !== undefined) imageUriCache.delete(oldest);
  }
  imageUriCache.set(key, task);
  return task;
}

function loadItemIconUri(imageId: string | null): Promise<string | null> {
  if (!imageId || !IMAGE_ID_RE.test(imageId)) return Promise.resolve(null);
  return getImagePngUri(
    [
      `https://cdn.itemdb.com.br/items/${imageId}.gif`,
      `https://images.neopets.com/items/${imageId}.gif`,
    ],
    160,
    160
  );
}

// ---------------- Formatting helpers ---------------- //

function formatNpFull(value: number, locale: 'en' | 'pt'): string {
  return Intl.NumberFormat(locale === 'pt' ? 'pt-BR' : 'en-US').format(Math.round(value));
}

function formatNpCompact(value: number, locale: 'en' | 'pt'): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const sep = locale === 'pt' ? ',' : '.';
  if (abs >= 1_000_000_000) {
    const b = abs / 1_000_000_000;
    const str = (b >= 100 ? b.toFixed(0) : b.toFixed(1).replace(/\.0$/, '')).replace('.', sep);
    return `${sign}${str}${locale === 'pt' ? 'bi' : 'B'}`;
  }
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const str = (m >= 100 ? m.toFixed(0) : m.toFixed(1).replace(/\.0$/, '')).replace('.', sep);
    return `${sign}${str}M`;
  }
  if (abs >= 10_000) {
    const k = abs / 1_000;
    const str = k.toFixed(1).replace(/\.0$/, '').replace('.', sep);
    return `${sign}${str}k`;
  }
  return formatNpFull(value, locale);
}

function formatDuration(ms: number): string {
  if (ms <= 0) return '<1m';
  const totalMin = Math.max(1, Math.round(ms / 60_000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function formatSeconds(ms: number, locale: 'en' | 'pt'): string {
  const str = (ms / 1000).toFixed(2);
  return `${locale === 'pt' ? str.replace('.', ',') : str}s`;
}

function formatWinRate(bought: number, clicks: number): string {
  if (!clicks) return '—';
  return `${Math.round((bought / clicks) * 100)}%`;
}

// ---------------- Shared Satori primitives (2x resolution) ---------------- //

type PreparedItem = RestockSummaryItem & { uri: string | null };

type RenderCtx = {
  input: RenderRestockSummaryInput;
  copy: (typeof COPY)['en'] | (typeof COPY)['pt'];
  logoUri: string;
  shopName: string;
  shopBannerUri: string | null;
  items: PreparedItem[];
  heroValue: number;
  heroLabel: string;
};

function BrandBar({
  logoUri,
  title,
  username,
  color,
  muted,
}: {
  logoUri: string;
  title: string;
  username: string | null;
  color: string;
  muted: string;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        gap: 20,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
        <img src={logoUri} alt="" width={44} height={44} />
        <div
          style={{
            display: 'flex',
            fontFamily: 'Silkscreen',
            fontSize: 22,
            letterSpacing: '0.06em',
            color,
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </div>
      </div>
      {username && (
        <div
          style={{
            display: 'block',
            fontFamily: 'DMSans',
            fontSize: 26,
            fontWeight: 500,
            color: muted,
            maxWidth: 280,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {`@${username}`}
        </div>
      )}
    </div>
  );
}

function CardFooter({ note, border, muted }: { note: string; border: string; muted: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 20,
        borderTop: `2px solid ${border}`,
        width: '100%',
      }}
    >
      <div style={{ display: 'flex', fontFamily: 'DMSans', fontSize: 26, fontWeight: 700 }}>
        itemdb.com.br/restock
      </div>
      <div style={{ display: 'flex', fontFamily: 'DMSans', fontSize: 24, color: muted }}>
        {note}
      </div>
    </div>
  );
}

function TornEdgeSvg({ width, color = COLORS.cream }: { width: number; color?: string }) {
  const tooth = 28;
  const count = Math.ceil(width / tooth);
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = i * tooth;
    parts.push(`L ${x + tooth / 2} 20 L ${x + tooth} 0`);
  }
  const d = `M 0 0 ${parts.join(' ')} Z`;
  return (
    <svg width={width} height={20} viewBox={`0 0 ${width} 20`}>
      <path d={d} fill={color} />
    </svg>
  );
}

function BarcodeSvg({ width }: { width: number }) {
  const pattern = [
    4, 2, 6, 2, 2, 4, 2, 6, 4, 2, 2, 4, 6, 2, 4, 2, 2, 6, 2, 4, 4, 2, 6, 2, 4, 2, 6, 2, 2, 4,
  ];
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  let i = 0;
  while (x < width) {
    const w = pattern[i % pattern.length];
    if (i % 2 === 0 && x + w <= width) {
      bars.push({ x, w });
    }
    x += w + 3;
    i++;
  }
  return (
    <svg width={width} height={52} viewBox={`0 0 ${width} 52`}>
      {bars.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={0} width={bar.w} height={52} fill={COLORS.ink} />
      ))}
    </svg>
  );
}

function ReceiptRow({
  iconUri,
  label,
  value,
}: {
  iconUri?: string | null;
  label: string;
  value: string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, maxWidth: '68%' }}>
        {iconUri && <img src={iconUri} alt="" width={40} height={40} style={{ flexShrink: 0 }} />}
        <div
          style={{
            display: 'block',
            fontFamily: 'DMSans',
            fontSize: 25,
            fontWeight: 500,
            color: COLORS.ink,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          flex: 1,
          minWidth: 20,
          height: 2,
          borderBottom: '3px dashed rgba(15, 31, 24, 0.32)',
          marginTop: 6,
        }}
      />
      <div
        style={{
          display: 'flex',
          fontFamily: 'Bricolage',
          fontWeight: 800,
          fontSize: 28,
          color: COLORS.ink,
          whiteSpace: 'nowrap',
        }}
      >
        {value}
      </div>
    </div>
  );
}

// ---------------- Style 1: Receipt (780 x 1120) ---------------- //

function renderReceipt(ctx: RenderCtx) {
  const { input, copy, logoUri, shopName, items, heroValue, heroLabel } = ctx;
  const paperWidth = 684;
  const showLosses = !input.hideMisses && input.lostCount > 0 && input.lostValue > 0;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: 780,
        height: 1120,
        backgroundColor: COLORS.lime,
        color: COLORS.ink,
        padding: '40px 44px 36px',
        gap: 28,
        fontFamily: 'DMSans',
      }}
    >
      <BrandBar
        logoUri={logoUri}
        title={copy.brand}
        username={input.username}
        color={COLORS.ink}
        muted="#2E3F36"
      />

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          alignItems: 'center',
          transform: 'rotate(1deg)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: paperWidth,
            flex: 1,
            backgroundColor: COLORS.cream,
            padding: '32px 32px 26px',
            gap: 16,
            boxShadow: '0 26px 52px rgba(15, 31, 24, 0.24)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              fontFamily: 'Silkscreen',
              fontSize: 26,
            }}
          >
            {copy.brand}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              fontSize: 22,
              color: COLORS.mutedDark,
            }}
          >
            {`${input.periodLabel} · ${shopName}`}
          </div>

          <div style={{ display: 'flex', borderTop: '3px dashed rgba(15, 31, 24, 0.38)' }} />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {items.map((item, idx) => (
              <ReceiptRow
                key={`${item.name}-${idx}`}
                iconUri={item.uri}
                label={item.name}
                value={item.price ? formatNpCompact(item.price, input.locale) : '—'}
              />
            ))}
          </div>

          <div style={{ display: 'flex', borderTop: '3px dashed rgba(15, 31, 24, 0.38)' }} />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <ReceiptRow
              label={copy.itemsBought}
              value={formatNpFull(input.itemsBought, input.locale)}
            />
            <ReceiptRow label={copy.timeRestocking} value={formatDuration(input.durationMs)} />
            {input.fastestBuyMs !== null && (
              <ReceiptRow
                label={copy.fastestBuy}
                value={formatSeconds(input.fastestBuyMs, input.locale)}
              />
            )}
            {showLosses && (
              <ReceiptRow
                label={copy.gotAway(input.lostCount)}
                value={`-${formatNpCompact(input.lostValue, input.locale)}`}
              />
            )}
          </div>

          <div style={{ display: 'flex', borderTop: '3px dashed rgba(15, 31, 24, 0.38)' }} />

          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              paddingTop: 4,
            }}
          >
            <div style={{ display: 'flex', fontFamily: 'Silkscreen', fontSize: 19 }}>
              {heroLabel}
            </div>
            <div
              style={{
                display: 'flex',
                fontFamily: 'Bricolage',
                fontWeight: 800,
                fontSize: 58,
                lineHeight: 1,
                letterSpacing: '-0.025em',
              }}
            >
              {`${formatNpCompact(heroValue, input.locale)} NP`}
            </div>
          </div>

          <div style={{ display: 'flex', flex: 1 }} />

          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 6 }}>
            <BarcodeSvg width={560} />
          </div>
        </div>
        <TornEdgeSvg width={paperWidth} />
      </div>

      <CardFooter note={input.periodLabel} border="rgba(15, 31, 24, 0.2)" muted="#2E3F36" />
    </div>
  );
}

// ---------------- Style 2: Stamps & Numbers (780 x 1120) ---------------- //

const STAMP_SLOTS = [
  { left: 10, top: 14, size: 106, rotate: -7 },
  { left: 152, top: 0, size: 104, rotate: 5 },
  { left: 294, top: 18, size: 100, rotate: -4 },
  { left: 432, top: 4, size: 96, rotate: 6 },
  { left: 562, top: 20, size: 94, rotate: -5 },
];

function renderStamps(ctx: RenderCtx) {
  const { input, copy, logoUri, shopName, items, heroValue, heroLabel } = ctx;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: 780,
        height: 1120,
        backgroundColor: COLORS.ink,
        color: COLORS.cream,
        padding: '34px 42px 30px',
        gap: 18,
        fontFamily: 'DMSans',
      }}
    >
      <BrandBar
        logoUri={logoUri}
        title={copy.brand}
        username={input.username}
        color={COLORS.lime}
        muted={COLORS.muted}
      />

      {/* Tilted Neopian Stamp Fan */}
      <div style={{ display: 'flex', position: 'relative', height: 154, width: '100%' }}>
        {items.map((item, idx) => {
          const slot = STAMP_SLOTS[idx];
          return (
            <div
              key={`${item.name}-${idx}`}
              style={{
                display: 'flex',
                position: 'absolute',
                left: slot.left,
                top: slot.top,
                backgroundColor: COLORS.cream,
                padding: 10,
                border: `4px dashed ${COLORS.ink}`,
                transform: `rotate(${slot.rotate}deg)`,
              }}
            >
              {item.uri && <img src={item.uri} alt="" width={slot.size} height={slot.size} />}
            </div>
          );
        })}
      </div>

      {/* Hero Number */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div
          style={{
            display: 'flex',
            fontFamily: 'Silkscreen',
            fontSize: 20,
            letterSpacing: '0.06em',
            color: COLORS.lime,
          }}
        >
          {heroLabel}
        </div>
        <div
          style={{
            display: 'flex',
            fontFamily: 'Bricolage',
            fontWeight: 800,
            fontSize: 82,
            lineHeight: 0.96,
            letterSpacing: '-0.03em',
            color: COLORS.lime,
          }}
        >
          {`${formatNpCompact(heroValue, input.locale)} NP`}
        </div>
        <div style={{ display: 'flex', fontSize: 24, color: COLORS.muted }}>
          {`${formatNpFull(heroValue, input.locale)} NP · ${formatNpFull(input.itemsBought, input.locale)} ${copy.itemsUnit} · ${formatDuration(input.durationMs)}`}
        </div>
      </div>

      {/* TopBoughtSlide-style rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items.map((item, i) => (
          <div
            key={`${item.name}-${i}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '9px 18px 9px 14px',
              borderRadius: 18,
              backgroundColor: COLORS.panel,
            }}
          >
            <div
              style={{
                display: 'flex',
                width: 30,
                justifyContent: 'center',
                fontFamily: 'Bricolage',
                fontWeight: 800,
                fontSize: 28,
                color: i === 0 ? COLORS.lime : COLORS.muted,
              }}
            >
              {i + 1}
            </div>
            <div
              style={{
                display: 'flex',
                width: 56,
                height: 56,
                borderRadius: 10,
                backgroundColor: COLORS.cream,
                padding: 4,
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {item.uri && <img src={item.uri} alt="" width={48} height={48} />}
            </div>
            <div
              style={{
                display: 'block',
                flex: 1,
                fontSize: 24,
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {item.name}
            </div>
            <div style={{ display: 'flex', fontSize: 24, fontWeight: 700, whiteSpace: 'nowrap' }}>
              {item.price ? `${formatNpCompact(item.price, input.locale)} NP` : '—'}
            </div>
          </div>
        ))}
      </div>

      {/* Bottom 3 tiles */}
      <div style={{ display: 'flex', gap: 14, marginTop: 'auto', width: '100%' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 0.9,
            gap: 2,
            padding: '14px 16px',
            borderRadius: 16,
            backgroundColor: COLORS.panel,
          }}
        >
          <div style={{ display: 'flex', fontSize: 18, color: COLORS.muted }}>
            {copy.fastestBuy}
          </div>
          <div style={{ display: 'flex', fontFamily: 'Bricolage', fontWeight: 800, fontSize: 30 }}>
            {input.fastestBuyMs !== null ? formatSeconds(input.fastestBuyMs, input.locale) : '—'}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 0.9,
            gap: 2,
            padding: '14px 16px',
            borderRadius: 16,
            backgroundColor: COLORS.panel,
          }}
        >
          <div style={{ display: 'flex', fontSize: 18, color: COLORS.muted }}>{copy.winRate}</div>
          <div style={{ display: 'flex', fontFamily: 'Bricolage', fontWeight: 800, fontSize: 30 }}>
            {formatWinRate(input.itemsBought, input.totalClicks)}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1.35,
            gap: 2,
            padding: '14px 16px',
            borderRadius: 16,
            backgroundColor: COLORS.panel,
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', fontSize: 18, color: COLORS.muted }}>{copy.topShop}</div>
          <div
            style={{
              display: 'block',
              fontFamily: 'Bricolage',
              fontWeight: 800,
              fontSize: 24,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {shopName}
          </div>
        </div>
      </div>

      <CardFooter note={input.periodLabel} border="rgba(243, 240, 230, 0.2)" muted={COLORS.muted} />
    </div>
  );
}

// ---------------- Style 3: Shopkeeper Card (780 x 1120) ---------------- //

function renderShopkeeperCard(ctx: RenderCtx) {
  const { input, copy, logoUri, shopName, shopBannerUri, items, heroValue, heroLabel } = ctx;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        width: 780,
        height: 1120,
        backgroundColor: COLORS.forest,
        color: COLORS.cream,
        fontFamily: 'DMSans',
        overflow: 'hidden',
      }}
    >
      {/* Diagonal stripe backdrop */}
      <svg
        width={780}
        height={1120}
        viewBox="0 0 780 1120"
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        {Array.from({ length: 42 }).map((_, idx) => {
          const offset = idx * 48 - 780;
          return (
            <line
              key={idx}
              x1={offset}
              y1={0}
              x2={offset + 1120}
              y2={1120}
              stroke="rgba(210, 255, 114, 0.08)"
              strokeWidth={22}
            />
          );
        })}
      </svg>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          padding: '40px 44px 36px',
          gap: 26,
          position: 'relative',
        }}
      >
        <BrandBar
          logoUri={logoUri}
          title={copy.brand}
          username={input.username}
          color={COLORS.lime}
          muted={COLORS.cream}
        />

        {/* Tilted trading-card frame */}
        <div
          style={{
            display: 'flex',
            flex: 1,
            padding: 16,
            borderRadius: 36,
            backgroundColor: COLORS.lime,
            boxShadow: '0 32px 70px rgba(0, 0, 0, 0.42)',
            transform: 'rotate(-1.3deg)',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              borderRadius: 24,
              border: `6px solid ${COLORS.ink}`,
              backgroundColor: COLORS.cream,
              color: COLORS.ink,
              overflow: 'hidden',
            }}
          >
            {/* Card header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                padding: '16px 24px',
                backgroundColor: COLORS.ink,
                color: COLORS.lime,
              }}
            >
              <div
                style={{
                  display: 'block',
                  fontFamily: 'Bricolage',
                  fontWeight: 800,
                  fontSize: 38,
                  lineHeight: 1.05,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: 480,
                }}
              >
                {shopName}
              </div>
              <div style={{ display: 'flex', fontFamily: 'Silkscreen', fontSize: 20 }}>
                {input.periodShort}
              </div>
            </div>

            {/* Shopkeeper banner */}
            {shopBannerUri && (
              <div
                style={{
                  display: 'flex',
                  height: 212,
                  width: '100%',
                  backgroundColor: COLORS.panel,
                  borderBottom: `6px solid ${COLORS.ink}`,
                  overflow: 'hidden',
                }}
              >
                <img
                  src={shopBannerUri}
                  alt=""
                  width={650}
                  height={212}
                  style={{
                    objectFit: 'cover',
                    objectPosition: 'center 25%',
                    width: '100%',
                    height: '100%',
                  }}
                />
              </div>
            )}

            {/* Body */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '24px 26px',
                gap: 20,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div
                    style={{
                      display: 'flex',
                      fontFamily: 'Silkscreen',
                      fontSize: 18,
                      color: COLORS.mutedDark,
                    }}
                  >
                    {heroLabel}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontFamily: 'Bricolage',
                      fontWeight: 800,
                      fontSize: 60,
                      lineHeight: 1,
                      letterSpacing: '-0.025em',
                    }}
                  >
                    {`${formatNpCompact(heroValue, input.locale)} NP`}
                  </div>
                </div>
                <div
                  style={{
                    display: 'flex',
                    padding: '10px 16px',
                    borderRadius: 16,
                    backgroundColor: COLORS.ink,
                    color: COLORS.lime,
                    fontFamily: 'Silkscreen',
                    fontSize: 18,
                  }}
                >
                  {`${formatNpFull(input.itemsBought, input.locale)} ${copy.itemsCaps}`}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: 14,
                  padding: '14px 0',
                  borderTop: '2px solid rgba(15, 31, 24, 0.16)',
                  borderBottom: '2px solid rgba(15, 31, 24, 0.16)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ display: 'flex', fontSize: 18, color: COLORS.mutedDark }}>
                    {copy.fastestShort}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontFamily: 'Bricolage',
                      fontWeight: 800,
                      fontSize: 28,
                    }}
                  >
                    {input.fastestBuyMs !== null
                      ? formatSeconds(input.fastestBuyMs, input.locale)
                      : '—'}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ display: 'flex', fontSize: 18, color: COLORS.mutedDark }}>
                    {copy.winRate}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontFamily: 'Bricolage',
                      fontWeight: 800,
                      fontSize: 28,
                    }}
                  >
                    {formatWinRate(input.itemsBought, input.totalClicks)}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ display: 'flex', fontSize: 18, color: COLORS.mutedDark }}>
                    {copy.timeShort}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontFamily: 'Bricolage',
                      fontWeight: 800,
                      fontSize: 28,
                    }}
                  >
                    {formatDuration(input.durationMs)}
                  </div>
                </div>
              </div>

              {/* Top 5 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 'auto' }}>
                <div
                  style={{
                    display: 'flex',
                    fontFamily: 'Silkscreen',
                    fontSize: 18,
                    color: COLORS.mutedDark,
                  }}
                >
                  {copy.hottestBuys}
                </div>
                {items.map((item, idx) => (
                  <div
                    key={`${item.name}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          width: 48,
                          height: 48,
                          borderRadius: 8,
                          border: '2px solid rgba(15, 31, 24, 0.18)',
                          backgroundColor: '#ffffff',
                          padding: 2,
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {item.uri && <img src={item.uri} alt="" width={42} height={42} />}
                      </div>
                      <div
                        style={{
                          display: 'block',
                          fontSize: 24,
                          fontWeight: 700,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.name}
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        fontFamily: 'Bricolage',
                        fontWeight: 800,
                        fontSize: 26,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.price ? formatNpCompact(item.price, input.locale) : '—'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <CardFooter
          note={input.periodLabel}
          border="rgba(243, 240, 230, 0.25)"
          muted={COLORS.muted}
        />
      </div>
    </div>
  );
}

// ---------------- Style 4: Wide Split for Discord (1240 x 700) ---------------- //

function renderWideSplit(ctx: RenderCtx) {
  const { input, copy, logoUri, shopName, items, heroValue, heroLabel } = ctx;

  return (
    <div
      style={{
        display: 'flex',
        width: 1240,
        height: 700,
        backgroundColor: COLORS.ink,
        color: COLORS.cream,
        fontFamily: 'DMSans',
      }}
    >
      {/* Left Lime Column */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: 500,
          backgroundColor: COLORS.lime,
          color: COLORS.ink,
          padding: 40,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <img src={logoUri} alt="" width={40} height={40} />
            <div
              style={{
                display: 'flex',
                fontFamily: 'Silkscreen',
                fontSize: 20,
                letterSpacing: '0.05em',
              }}
            >
              {copy.brand}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'flex',
                padding: '6px 14px',
                backgroundColor: COLORS.ink,
                color: COLORS.lime,
                borderRadius: 12,
                fontFamily: 'Silkscreen',
                fontSize: 18,
              }}
            >
              {input.periodLabel.toUpperCase()}
            </div>
            {input.username && (
              <div
                style={{
                  display: 'block',
                  fontSize: 24,
                  fontWeight: 700,
                  color: '#2E3F36',
                  maxWidth: 220,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {`@${input.username}`}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#2E3F36' }}>
              {heroLabel}
            </div>
            <div
              style={{
                display: 'flex',
                fontFamily: 'Bricolage',
                fontWeight: 800,
                fontSize: 84,
                lineHeight: 0.95,
                letterSpacing: '-0.03em',
              }}
            >
              {`${formatNpCompact(heroValue, input.locale)} NP`}
            </div>
            <div style={{ display: 'flex', fontSize: 22, fontWeight: 500, color: '#2E3F36' }}>
              {`${formatNpFull(heroValue, input.locale)} NP`}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              paddingTop: 20,
              borderTop: '3px solid rgba(15, 31, 24, 0.22)',
              fontSize: 24,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', color: '#2E3F36' }}>{copy.bought}</div>
              <div style={{ display: 'flex', fontWeight: 700 }}>
                {`${formatNpFull(input.itemsBought, input.locale)} (${formatWinRate(input.itemsBought, input.totalClicks)})`}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', color: '#2E3F36' }}>{copy.fastestShort}</div>
              <div style={{ display: 'flex', fontWeight: 700 }}>
                {input.fastestBuyMs !== null
                  ? formatSeconds(input.fastestBuyMs, input.locale)
                  : '—'}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', color: '#2E3F36' }}>{copy.timeShort}</div>
              <div style={{ display: 'flex', fontWeight: 700 }}>
                {formatDuration(input.durationMs)}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14 }}>
              <div style={{ display: 'flex', color: '#2E3F36' }}>{copy.topShop}</div>
              <div
                style={{
                  display: 'block',
                  fontWeight: 700,
                  maxWidth: 260,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {shopName}
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            fontSize: 24,
            fontWeight: 700,
            paddingTop: 16,
            borderTop: '3px solid rgba(15, 31, 24, 0.22)',
          }}
        >
          itemdb.com.br/restock
        </div>
      </div>

      {/* Right Deep Ink Column */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          padding: 40,
          gap: 18,
          justifyContent: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'flex',
              fontFamily: 'Silkscreen',
              fontSize: 22,
              letterSpacing: '0.06em',
              color: COLORS.lime,
            }}
          >
            {copy.hottestBuys}
          </div>
          <div style={{ display: 'flex', fontSize: 22, color: COLORS.muted }}>
            {`${formatNpFull(input.totalRefreshes, input.locale)} ${copy.refreshes}`}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {items.map((item, i) => {
            const subParts: string[] = [];
            if (item.boughtInMs !== null && item.boughtInMs > 0) {
              subParts.push(formatSeconds(item.boughtInMs, input.locale));
            }
            if (item.rarity !== null) {
              subParts.push(`r${item.rarity}`);
            }

            return (
              <div
                key={`${item.name}-${i}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 20,
                  padding: '14px 22px 14px 16px',
                  borderRadius: 20,
                  backgroundColor: COLORS.panel,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    width: 34,
                    justifyContent: 'center',
                    fontFamily: 'Bricolage',
                    fontWeight: 800,
                    fontSize: 34,
                    color: i === 0 ? COLORS.lime : COLORS.muted,
                  }}
                >
                  {i + 1}
                </div>
                <div
                  style={{
                    display: 'flex',
                    width: 76,
                    height: 76,
                    borderRadius: 14,
                    backgroundColor: COLORS.cream,
                    padding: 6,
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {item.uri && <img src={item.uri} alt="" width={64} height={64} />}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'block',
                      fontSize: 26,
                      fontWeight: 700,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.name}
                  </div>
                  {subParts.length > 0 && (
                    <div style={{ display: 'flex', fontSize: 22, color: COLORS.muted }}>
                      {subParts.join(' · ')}
                    </div>
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontFamily: 'Bricolage',
                    fontWeight: 800,
                    fontSize: 30,
                    color: i === 0 ? COLORS.lime : COLORS.cream,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.price ? `${formatNpCompact(item.price, input.locale)} NP` : '—'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const STYLE_DIMENSIONS: Record<RestockSummaryStyle, { width: number; height: number }> = {
  receipt: { width: 780, height: 1120 },
  stamps: { width: 780, height: 1120 },
  shopkeeper: { width: 780, height: 1120 },
  wide: { width: 1240, height: 700 },
};

export async function renderRestockSummaryCard(input: RenderRestockSummaryInput): Promise<Buffer> {
  const copy = COPY[input.locale === 'pt' ? 'pt' : 'en'];
  const sliced = input.hottestBought.slice(0, 5);
  const shopInfo = restockShopInfo[String(input.favoriteShopId)];
  const shopName = shopInfo?.name ?? copy.unknownShop;

  const [fonts, logoUri, shopBannerUri, ...itemUris] = await Promise.all([
    getSummaryFonts(),
    getLogoUri(),
    input.style === 'shopkeeper' && shopInfo
      ? getImagePngUri([getShopkeeperImage(shopInfo.id)])
      : Promise.resolve(null),
    ...sliced.map((item) => loadItemIconUri(item.imageId)),
  ]);

  const items: PreparedItem[] = sliced.map((item, idx) => ({
    ...item,
    uri: itemUris[idx] ?? null,
  }));

  const useProfit = input.estProfit !== null;
  const heroValue = useProfit ? input.estProfit! : input.estRevenue;
  const heroLabel = useProfit ? copy.estProfit : copy.estRevenue;

  const ctx: RenderCtx = {
    input,
    copy,
    logoUri,
    shopName,
    shopBannerUri,
    items,
    heroValue,
    heroLabel,
  };

  let element: React.ReactElement;
  switch (input.style) {
    case 'receipt':
      element = renderReceipt(ctx);
      break;
    case 'stamps':
      element = renderStamps(ctx);
      break;
    case 'shopkeeper':
      element = renderShopkeeperCard(ctx);
      break;
    case 'wide':
      element = renderWideSplit(ctx);
      break;
  }

  const { width, height } = STYLE_DIMENSIONS[input.style];
  const res = new ImageResponse(element, { width, height, fonts });
  return Buffer.from(await res.arrayBuffer());
}
