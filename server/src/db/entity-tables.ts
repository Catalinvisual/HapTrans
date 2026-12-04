import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

// ---------------------------------------------------------------------------
// Missing-table materialisation and column type mapping.
//
// TypeORM's `synchronize` is never used on live databases, so entity tables
// that do not exist yet are created here from entity metadata. Two rules matter:
//
//  - a TypeScript *numeric* enum (`UNSET = 0`, `AUTOMATIC = 15`) is stored as an
//    integer column. Emitting it as a PostgreSQL enum produced
//    `column "firstSolutionStrategy" is of type ..._enum but default expression
//    is of type integer` and the table was never created;
//  - a TypeScript *string* enum becomes a real PostgreSQL enum. Its type name is
//    the TypeORM name, which PostgreSQL folds to lower case, and its default is
//    a quoted label, never a bare number.
// ---------------------------------------------------------------------------

/** Maps a TypeORM column to a PostgreSQL type. */
export function pgColType(col: { type?: unknown; length?: string | number }): string {
  const t = String(col.type || '').toLowerCase();
  if (t === 'uuid') return 'uuid';
  if (t === 'boolean' || t === 'bool') return 'boolean';
  if (t.includes('json')) return t === 'jsonb' ? 'jsonb' : 'json';
  if (t.includes('int')) {
    if (t.includes('bigint')) return 'bigint';
    if (t.includes('smallint')) return 'smallint';
    return 'integer';
  }
  if (t.includes('numeric') || t.includes('decimal') || t.includes('money')) return 'numeric';
  if (t.includes('real') || t === 'float4') return 'real';
  if (t.includes('double') || t === 'float8') return 'double precision';
  if (t === 'float') return 'numeric';
  if (t.includes('timestamp')) return t.includes('with time zone') || t.includes('timestamptz') ? 'timestamptz' : 'timestamp';
  if (t === 'date') return 'date';
  if (t === 'datetime') return 'timestamp';
  if (t === 'time') return 'time';
  if (t.includes('text')) return 'text';
  if (t.includes('char') || t === 'string') return col.length ? `varchar(${col.length})` : 'varchar';
  return 'varchar';
}

const isNumericEnum = (values: unknown[]): boolean =>
  values.length > 0 && values.every((value) => typeof value === 'number');

/**
 * TypeScript numeric enums are objects with reverse mappings
 * (`{ AUTOMATIC: 15, 15: 'AUTOMATIC' }`). They are numeric enums, not string
 * enums: the column must be integer and the default must stay a number.
 */
const parseEnum = (raw: unknown): { values: unknown[]; numeric: boolean } | null => {
  if (Array.isArray(raw)) return { values: raw, numeric: isNumericEnum(raw) };
  if (!raw || typeof raw !== 'object') return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (!entries.length) return null;
  const numeric = entries.every(([key, value]) =>
    typeof value === 'number' || (typeof value === 'string' && String((raw as Record<string, unknown>)[value]) === key),
  );
  if (numeric) return { values: entries.filter(([, value]) => typeof value === 'number').map(([, value]) => value), numeric: true };
  return { values: entries.map(([, value]) => value), numeric: false };
};

const quoteLiteral = (value: unknown): string => String(value).replace(/'/g, "''");

const defaultClause = (value: unknown, enumLabels: string[] | null): string => {
  if (value === undefined) return '';
  const resolved = typeof value === 'function' ? (value as () => unknown)() : value;
  if (resolved === undefined || resolved === null) return '';
  if (enumLabels) {
    // Enum labels are text in PostgreSQL, even when the TS enum is numeric:
    // the stored value is the label as a string.
    return ` DEFAULT '${quoteLiteral(resolved)}'`;
  }
  if (typeof resolved === 'boolean') return ` DEFAULT ${resolved}`;
  if (typeof resolved === 'number') return ` DEFAULT ${resolved}`;
  if (typeof resolved === 'string') {
    const lower = resolved.toLowerCase();
    return /^(current_timestamp|now\(\)|true|false|[0-9]+)$/.test(lower) || resolved.startsWith('gen_random_uuid')
      ? ` DEFAULT ${resolved}`
      : ` DEFAULT '${quoteLiteral(resolved)}'`;
  }
  return '';
};

export interface MaterializeResult {
  created: string[];
  failed: Array<{ table: string; error: string }>;
}

/**
 * Creates entity tables that do not exist yet. Never alters an existing table,
 * never drops anything, and keeps going when one table fails.
 */
export async function materializeMissingTables(ds: DataSource): Promise<MaterializeResult> {
  const result: MaterializeResult = { created: [], failed: [] };
  let listed: unknown;
  try {
    listed = await ds.query(`SELECT tablename FROM pg_tables WHERE schemaname='public'`);
  } catch {
    return result;
  }
  const exists = new Set((listed as Array<{ tablename: string }>).map((row) => row.tablename));
  const enumsByName = new Map<string, string[]>();

  for (const meta of ds.entityMetadatas) {
    if (exists.has(meta.tableName)) continue;
    const enumDefs: string[] = [];
    const cols: string[] = [];
    for (const col of meta.columns) {
      // TypeORM keeps a TypeScript enum as the object itself, so both shapes
      // (array and object) have to be recognised; otherwise a numeric enum is
      // materialised as varchar with an integer default.
      const parsedEnum = parseEnum(col.enum);
      const numericEnum = parsedEnum?.numeric ?? false;
      // TypeORM names an enum "<table>_<column>_enum"; PostgreSQL folds the
      // unquoted name to lower case.
      const enumTypeName = `${meta.tableName}_${col.databaseName}_enum`.toLowerCase();
      let type = pgColType(col);
      let enumLabels: string[] | null = null;

      if (parsedEnum && parsedEnum.values.length && !numericEnum) {
        enumLabels = parsedEnum.values.map((value) => String(value));
        if (!enumsByName.has(enumTypeName)) {
          enumsByName.set(enumTypeName, enumLabels);
          enumDefs.push(
            `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='${enumTypeName}') ` +
            `THEN CREATE TYPE "${enumTypeName}" AS ENUM (${enumLabels.map((label) => `'${quoteLiteral(label)}'`).join(', ')}); END IF; END $$;`,
          );
        }
        type = `"${enumTypeName}"`;
      } else if (numericEnum) {
        type = 'integer';
        if (typeof col.default === 'number') type = 'integer';
      }

      const nullable = col.isNullable ? '' : ' NOT NULL';
      let dflt = '';
      if (col.isGenerated && col.generationStrategy === 'uuid') {
        dflt = ' DEFAULT gen_random_uuid()';
      } else if (col.default !== undefined) {
        dflt = defaultClause(col.default, enumLabels);
      }
      cols.push(`"${col.databaseName}" ${type}${nullable}${dflt}`);
    }
    if (!cols.length) continue;
    for (const statement of enumDefs) {
      try {
        await ds.query(statement);
      } catch {
        // The type may exist already; the CREATE TABLE below is authoritative.
      }
    }
    const pk = meta.primaryColumns[0]?.databaseName;
    try {
      await ds.query(
        `CREATE TABLE IF NOT EXISTS "${meta.tableName}" (${cols.join(', ')}${pk ? `, PRIMARY KEY ("${pk}")` : ''})`,
      );
      Logger.log(`materialized missing table: ${meta.tableName}`, 'DB');
      exists.add(meta.tableName);
      result.created.push(meta.tableName);
    } catch (err) {
      const message = (err as Error)?.message || String(err);
      Logger.error(`materialize failed for ${meta.tableName}: ${message}`, undefined, 'DB');
      result.failed.push({ table: meta.tableName, error: message });
    }
  }
  return result;
}
