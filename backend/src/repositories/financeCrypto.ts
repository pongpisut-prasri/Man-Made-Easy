import { decryptField, encryptField } from '../utils/fieldCrypto.js';

export type MoneyTable = 'fixed_costs' | 'extra_expenses';
const aad = (userId: string, table: MoneyTable, field: 'name' | 'amount') => `${userId}:${table}.${field}`;

export const seal = (userId: string, table: MoneyTable, field: 'name' | 'amount', v: string) =>
  encryptField(v, aad(userId, table, field));

export type Sealed = { name: string | null; amount: string | null; name_enc: string | null; amount_enc: string | null };

/** Ciphertext wins; plaintext is only read for legacy rows not yet encrypted. */
export function open<T extends Sealed>(userId: string, table: MoneyTable, row: T) {
  const { name_enc, amount_enc, ...rest } = row;
  return {
    ...rest,
    name: name_enc === null ? row.name! : decryptField(name_enc, aad(userId, table, 'name')),
    amount: amount_enc === null ? row.amount! : decryptField(amount_enc, aad(userId, table, 'amount')),
  };
}
