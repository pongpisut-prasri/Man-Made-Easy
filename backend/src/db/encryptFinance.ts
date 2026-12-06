// One-off: encrypts legacy plaintext finance rows and clears the plaintext. Irreversible without the key.
// Run: npx tsx src/db/encryptFinance.ts
import { pathToFileURL } from 'node:url';
import { seal, type MoneyTable } from '../repositories/financeCrypto.js';
import { withTx } from '../repositories/tx.js';
import { pool } from './pool.js';

/** `userId` limits the run to one user (used by tests). Returns the number of rows changed. */
export async function encryptLegacyFinance(userId?: string): Promise<number> {
  return withTx(async (tx) => {
    let changed = 0;
    for (const table of ['fixed_costs', 'extra_expenses'] as MoneyTable[]) {
      const r = await tx.query(
        `SELECT id, user_id, name, amount FROM ${table}
          WHERE (name IS NOT NULL OR amount IS NOT NULL) AND ($1::uuid IS NULL OR user_id = $1::uuid) FOR UPDATE`,
        [userId ?? null],
      );
      for (const row of r.rows) {
        await tx.query(
          `UPDATE ${table} SET name_enc = COALESCE($2, name_enc), amount_enc = COALESCE($3, amount_enc), name = NULL, amount = NULL
            WHERE id = $1`,
          [row.id,
            row.name === null ? null : seal(row.user_id, table, 'name', row.name),
            row.amount === null ? null : seal(row.user_id, table, 'amount', row.amount)],
        );
        changed++;
      }
    }
    return changed;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(`encrypted ${await encryptLegacyFinance()} rows`);
  await pool.end();
}
