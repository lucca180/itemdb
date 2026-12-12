/**
 * True when MariaDB's fulltext parser rejected a BOOLEAN MODE search string (unbalanced
 * parentheses, an operator with no term like "a -", ...). Those come from user input, unlike a
 * plain SQL syntax error, which shares code 1064 but starts with "You have an error in your SQL".
 */
export function isFulltextSyntaxError(error: unknown): boolean {
  const cause = (
    error as { meta?: { driverAdapterError?: { cause?: { code?: unknown; message?: unknown } } } }
  )?.meta?.driverAdapterError?.cause;

  return (
    cause?.code === 1064 &&
    typeof cause.message === 'string' &&
    cause.message.startsWith('syntax error')
  );
}
