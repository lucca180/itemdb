/** Totals written by trade owners are round, prices per unit often aren't. */
const ROUND_STEP = 1000;

type LotTotal = {
  value: number;
  /** the price per unit was rounded, so the total is the closest round value */
  approximate: boolean;
};

/**
 * Total of a stack from its price per unit, or null when there is nothing to add up.
 * 14m / 3 is stored as 4,666,667 each, which multiplies back to 14,000,001: when the leftover is
 * smaller than the amount it can only come from that division, so the round total is returned.
 */
export const getLotTotal = (
  unitPrice: number | null | undefined,
  amount: number
): LotTotal | null => {
  if (!unitPrice || amount <= 1) return null;

  const total = unitPrice * amount;
  const rounded = Math.round(total / ROUND_STEP) * ROUND_STEP;
  const leftover = Math.abs(total - rounded);

  if (rounded > 0 && leftover > 0 && leftover < amount) {
    return { value: rounded, approximate: true };
  }

  return { value: total, approximate: false };
};
