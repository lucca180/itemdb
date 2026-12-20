import type { NextApiRequest, NextApiResponse } from 'next';
import { dti } from '../../../../../utils/item/impress';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import {
  cdnExists,
  copyS3Object,
  isR2Configured,
  uploadToS3,
} from '../../../../../utils/googleCloud';
import {
  allSpecies,
  findPetColorId,
  findPetColorName,
  getSpeciesId,
} from '../../../../../utils/pet-utils';
import { fetchAllNeopetsColors } from '@utils/pet-colors';
import { colorPreviewAliasPath } from '@utils/cdnPreview';
import { checkPetColorExists } from '../../../v1/tools/petcolors';
import prisma from '../../../../../utils/prisma';
import { ItemRevalidateTags, revalidateItem } from '@utils/item/revalidateItem';
import { Chance } from 'chance';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    return res.status(200).json({});
  }

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { id, refresh, hash, iid } = req.query;

  let canvas;
  let ctx;

  try {
    if (!id) return res.status(400).send('No image id provided');

    const requestedId = (id as string).split('.')[0];
    if (!/^[a-zA-Z0-9_-]+$/.test(requestedId)) return res.status(400).send('Invalid image id');
    let img_id = requestedId;

    const species = img_id.split('_')[0];
    const color = img_id.split('_')[1];

    const colors = await fetchAllNeopetsColors();
    let colorId = color ? findPetColorId(color, colors) : null;
    let speciesId = getSpeciesId(species);

    if (!colorId && !speciesId) return res.status(404).send('Pet Color Combo Not Found');
    else if (colorId && speciesId) {
      const comboExists = await checkPetColorExists(colorId, speciesId);
      if (!comboExists) return res.status(404).send('Pet Color Combo Not Found');
    } else {
      const existentCombo = await prisma.colorSpecies.findFirst({
        where: {
          OR: [{ color_id: colorId ?? undefined }, { species_id: speciesId ?? undefined }],
        },
      });

      if (!existentCombo) return res.status(404).send('Pet Color Combo Not Found');

      if (!colorId) colorId = existentCombo.color_id;
      if (!speciesId) speciesId = existentCombo.species_id;

      img_id = `${allSpecies[speciesId]}_${findPetColorName(colorId, colors)}`;
    }

    const path = `colors/${img_id}.png`;
    const aliasPath = colorPreviewAliasPath(requestedId, img_id);
    const exists = await cdnExists(path);

    const forceRefresh = refresh === 'true';

    if (exists && !forceRefresh) {
      if (aliasPath && isR2Configured() && !(await cdnExists(aliasPath))) {
        try {
          await copyS3Object(path, aliasPath);
        } catch (error) {
          console.error('Failed to backfill color preview alias', error);
        }
      }

      res.setHeader('Cache-Control', forceRefresh ? 'no-cache' : 'public, max-age=2592000');

      const urlPath = `https://cdn.itemdb.com.br/${path}`;
      const cacheKeyPath = hash ? `?hash=${hash}` : '';

      res.redirect(urlPath + cacheKeyPath);

      return;
    } else {
      canvas = createCanvas(600, 600);
      ctx = canvas.getContext('2d');

      const imagesURLs = await fetchPetPreviewImages(speciesId, colorId);
      // DTI has no data for this combo yet (e.g. brand-new colors): serve the fallback
      // image uncached so <img> doesn't break and the next request retries DTI.
      if (!imagesURLs) return await sendFallbackImage(res, 404);
      if (imagesURLs.length === 0) throw new Error('No layers found');

      const imagesPromises = [];
      for (const img of imagesURLs) {
        imagesPromises.push(loadImage(img));
      }

      const images = await Promise.all(imagesPromises);

      for (const img of images) ctx.drawImage(img, 0, 0, 600, 600);

      const buffer = await canvas.encode('webp', 100);

      const canPersist = isR2Configured();
      if (canPersist) {
        await uploadToS3(path, buffer, 'image/webp');
        if (aliasPath) await uploadToS3(aliasPath, buffer, 'image/webp');
      }

      res.writeHead(200, {
        'Content-Type': 'image/webp',
        'Content-Length': buffer.length,
        'Cache-Control': forceRefresh || !canPersist ? 'no-cache' : 'public, max-age=2592000',
      });

      res.end(buffer);

      if (forceRefresh && iid) {
        const chance = new Chance();
        const item = await prisma.items.findUnique({
          where: { internal_id: Number(iid) },
        });

        if (!item) return;

        await prisma.items.update({
          where: { internal_id: item.internal_id },
          data: { imgCacheOverride: chance.hash({ length: 10 }) },
        });

        await revalidateItem(item.internal_id, ItemRevalidateTags.colors(item.internal_id));
      }

      return;
    }
  } catch (e) {
    console.error(e);
    if (res.headersSent) return;
    await sendFallbackImage(res, 400);
    return;
  }
}

const sendFallbackImage = async (res: NextApiResponse, status: number) => {
  const img = await loadImage('./public/oops.png');
  const canvas = createCanvas(600, 600);
  const ctx = canvas.getContext('2d');

  ctx.drawImage(img, 0, 0);

  const buffer = await canvas.encode('webp', 50);

  res.writeHead(status, {
    'Content-Type': 'image/webp',
    'Content-Length': buffer.length,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Error-Image': 'true',
    Expires: 0,
  });

  res.end(buffer);
};

const fetchPetPreviewImages = async (species_id: number, color_id: number) => {
  const petPreviewData = await dti.fetchPetPreview(species_id, color_id);
  if (!petPreviewData) return null;

  const layers = petPreviewData.layers.sort((a, b) => a.zone.depth - b.zone.depth);

  if (layers.length === 0) throw 'No layers found';

  const imagesURLs = [];

  for (const layer of layers) {
    // DTI may have no image for a layer; skip it instead of breaking the whole preview
    if (layer.imageUrlV2) imagesURLs.push(layer.imageUrlV2);
  }

  return imagesURLs;
};
