import { createContext, useContext } from 'react';
import { trackEventWhenReady } from '@utils/umami';

/**
 * Umami events of the Review. Every event carries the chapter:
 * - `review-slide`: a slide was shown (`slide`, 1-based, and `total`);
 * - `review-share`: an image was downloaded, copied or shared (`action`, `image` = slide | card,
 *   and `slide` for slide images);
 * - `review-answer`: a personality question was answered (`question`, `answer` = type);
 * - `review-trivia`: a bonus question was answered (`question`, `correct`);
 * - `review-result`: the result slide was shown (`type`, plus `answered` in the general chapter).
 */
export type ReviewEvent =
  'review-slide' | 'review-share' | 'review-answer' | 'review-trivia' | 'review-result';

export type ReviewChapter = 'general' | 'restock';

type EventData = Record<string, string | number | boolean>;

export type ReviewTracker = (event: ReviewEvent, data?: EventData) => void;

const noop: ReviewTracker = () => {};

/** Tracker for one chapter; `null` (the demo) sends nothing. */
export const reviewTracker = (chapter: ReviewChapter | null): ReviewTracker =>
  chapter ? (event, data) => trackEventWhenReady(event, { chapter, ...data }) : noop;

export const ReviewTrackContext = createContext<ReviewTracker>(noop);

export const useReviewTrack = () => useContext(ReviewTrackContext);
