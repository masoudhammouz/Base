import { getTableName, sql, type Table } from "drizzle-orm";

/**
 * Fully-qualified column reference ("products"."id") for correlated
 * subqueries. Drizzle leaves columns unqualified in single-table selects,
 * which is ambiguous (or silently wrong) inside a subquery.
 */
export function q(table: Table, column = "id") {
  return sql.raw(`"${getTableName(table)}"."${column}"`);
}
