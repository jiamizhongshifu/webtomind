export function parseSingleByteRange(
  value: string | null,
  total: number
): { offset: number; length: number } | null {
  if (!value) return null;
  const match = value.match(/^bytes=(\d+)-(\d*)$/);
  if (!match) return null;
  const offset = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : total - 1;
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(requestedEnd) ||
    offset < 0 ||
    requestedEnd < offset ||
    offset >= total
  ) {
    return null;
  }
  const end = Math.min(total - 1, requestedEnd);
  return { offset, length: end - offset + 1 };
}
