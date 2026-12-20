import type { NextApiRequest, NextApiResponse } from 'next';
import { dti, getVisibleLayers, resolveItemAppearanceConflicts } from '@utils/item/impress';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { cdnExists, isR2Configured, uploadToS3 } from '@utils/googleCloud';
import prisma from '@utils/prisma';
import queryString from 'query-string';
import { Chance } from 'chance';
import { ItemRevalidateTags, revalidateItem } from '@utils/item/revalidateItem';
import { outfitPreviewPathHash } from '@utils/outfitPreviewUrl';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    return res.status(200).json({});
  }

  if (req.method !== 'GET' || !req.url)
    return res.status(405).json({ error: 'Method not allowed' });
  let start = Date.now();
  const { refresh, hash, parent_iid, petId, colorId } = req.query;
  const reqQuery = queryString.parse(req.url.split('?')[1], {
    arrayFormat: 'bracket',
  }) as any;

  let canvas;
  let ctx;

  const itemsIds = reqQuery.iid as string[];
  if (!itemsIds || !itemsIds.length) return res.status(400).send('No item iids provided');

  const speciesId = parseOptionalId(petId ?? reqQuery.petId);
  const parsedColorId = parseOptionalId(colorId ?? reqQuery.colorId);

  try {
    const parsedItemIds = itemsIds.map((itemId) => parseInt(itemId));
    const items = await prisma.items.findMany({
      where: {
        internal_id: {
          in: parsedItemIds,
        },
      },
    });

    start = updateServerTime('item-lookup', start, res);
    if (!items || !items.length) return res.status(404).send('Item not found');

    const itemsById = new Map(items.map((item) => [item.internal_id, item]));
    const orderedItems = parsedItemIds
      .map((itemId) => itemsById.get(itemId))
      .filter((item) => item !== undefined);

    const pathHash = outfitPreviewPathHash(
      orderedItems.map((item) => item.internal_id),
      speciesId,
      parsedColorId
    );
    const path = `preview/${pathHash}.png`;

    const forceRefresh = refresh === 'true';
    const exists = forceRefresh ? null : await cdnExists(path);

    start = updateServerTime('cdn-check', start, res);

    if (exists && !forceRefresh) {
      res.setHeader('Cache-Control', 'public, max-age=2592000');

      const urlPath = `https://cdn.itemdb.com.br/${path}`;
      const cacheKeyPath = hash ? `?hash=${hash}` : '';

      res.redirect(urlPath + cacheKeyPath);

      return;
    } else {
      canvas = createCanvas(600, 600);
      ctx = canvas.getContext('2d');
      start = updateServerTime('canvas-setup', start, res);

      const imagesURLs = await handleRegularStyle(
        orderedItems.map((item) => ({ item_id: item.item_id, name: item.name })),
        { speciesId, colorId: parsedColorId }
      );
      start = updateServerTime('dti-fetch', start, res);

      if (imagesURLs.length === 0) throw new Error('No layers found');

      const imagesPromises = [];

      for (const img of imagesURLs) {
        imagesPromises.push(loadImage(img));
      }
      const images = await Promise.all(imagesPromises);
      start = updateServerTime('load-images', start, res);

      for (const img of images) ctx.drawImage(img, 0, 0, 600, 600);
      start = updateServerTime('draw-images', start, res);

      const buffer = await canvas.encode('webp', 100);

      updateServerTime('encode-image', start, res);

      const canPersist = isR2Configured();

      res.writeHead(200, {
        'Content-Type': 'image/webp',
        'Content-Length': buffer.length,
        'Cache-Control': forceRefresh || !canPersist ? 'no-cache' : 'public, max-age=2592000',
      });

      res.end(buffer);

      if (canPersist) {
        await uploadToS3(path, buffer, 'image/webp');
      }

      if (forceRefresh && parent_iid) {
        const chance = new Chance();
        const item = await prisma.items.findUnique({
          where: { internal_id: Number(parent_iid) },
        });

        if (!item) return;

        await prisma.items.update({
          where: { internal_id: item.internal_id },
          data: { imgCacheOverride: chance.hash({ length: 10 }) },
        });

        await revalidateItem(item.internal_id, ItemRevalidateTags.preview(item.internal_id));
      }

      return;
    }
  } catch (e) {
    if (res.headersSent) {
      console.error(e);
      return;
    }

    const img = await loadImage('./public/oops.png');

    if (!canvas || !ctx) {
      canvas = createCanvas(600, 600);
      ctx = canvas.getContext('2d');
    }

    ctx.drawImage(img, 0, 0);

    const buffer = await canvas.encode('webp', 50);

    res.writeHead(400, {
      'Content-Type': 'image/webp',
      'Content-Length': buffer.length,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Error-Image': 'true',
      Expires: 0,
    });

    res.end(buffer);
    return;
  }
}

const handleRegularStyle = async (
  items: { item_id: number | null; name: string }[],
  options?: { speciesId?: number; colorId?: number }
): Promise<string[]> => {
  const outfitPreview = await dti.fetchOutfitPreview(items, options);

  if (!outfitPreview.length) {
    throw new Error('Item Preview not found');
  }

  // items DTI doesn't know come back null; fail instead of hiding them so they can be investigated
  const missing = items.filter((_, i) => !outfitPreview[i]);
  if (missing.length) {
    throw new Error(
      `DTI item not found: ${missing.map((item) => `${item.name} (${item.item_id})`).join(', ')}`
    );
  }

  const itemAppearances = resolveItemAppearanceConflicts(
    outfitPreview.map((item) => item!.canonicalAppearance)
  );
  const petAppearance = itemAppearances[0]?.body.canonicalAppearance;
  const layers = getVisibleLayers(petAppearance, itemAppearances);

  if (layers.length === 0) throw 'No layers found';

  const imagesURLs = [];

  for (const layer of layers) {
    // DTI may have no image for a layer; skip it instead of breaking the whole preview
    if (layer.imageUrlV2) imagesURLs.push(layer.imageUrlV2);
  }

  return imagesURLs;
};

const parseOptionalId = (value: unknown): number | undefined => {
  if (value == null || value === '') return undefined;
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

const updateServerTime = (label: string, startTime: number, response: NextApiResponse) => {
  const endTime = Date.now();
  const value = endTime - startTime;
  const serverTime = response.getHeader('Server-Timing') || '';
  const newServerTime = serverTime
    ? `${serverTime}, ${label};dur=${value}`
    : `${label};dur=${value}`;

  response.setHeader('Server-Timing', newServerTime);
  return endTime;
};
