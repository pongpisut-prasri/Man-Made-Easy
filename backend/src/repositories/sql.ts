/**
 * Builds "col = $n[::cast], ..., updated_at = now()" from the defined fields only.
 * Column names/casts come from code, never from client input; values are always bound params.
 */
export function buildSet(
  fields: Record<string, unknown>,
  firstParam: number,
  casts: Record<string, string> = {},
): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  for (const [col, val] of Object.entries(fields)) {
    if (val === undefined) continue;
    params.push(val);
    parts.push(`${col} = $${firstParam + params.length - 1}${casts[col] ? `::${casts[col]}` : ''}`);
  }
  parts.push('updated_at = now()');
  return { sql: parts.join(', '), params };
}
