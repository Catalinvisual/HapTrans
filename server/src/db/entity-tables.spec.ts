import { DataSource } from 'typeorm';
import { materializeMissingTables, pgColType } from './entity-tables';
import { FirstSolutionStrategy } from '../planning/planning-profile.entity';

/** Minimal stand-in for the TypeORM metadata the materialiser reads. */
const fakeDataSource = (tableName: string, columns: any[]) => {
  const statements: string[] = [];
  const ds = {
    query: async (sql: string) => {
      statements.push(sql);
      return [];
    },
    entityMetadatas: [
      {
        tableName,
        columns,
        primaryColumns: [{ databaseName: 'id' }],
      },
    ],
  } as unknown as DataSource;
  return { ds, statements };
};

describe('database schema materialisation', () => {
  it('maps a numeric TypeORM enum to integer, not to a PostgreSQL enum', () => {
    const { ds, statements } = fakeDataSource('planning_profiles', [
      { databaseName: 'id', type: 'uuid', isGenerated: true, generationStrategy: 'uuid', isNullable: false, enum: null },
      {
        databaseName: 'firstSolutionStrategy',
        type: 'enum',
        enum: FirstSolutionStrategy,
        default: FirstSolutionStrategy.AUTOMATIC,
        isNullable: false,
      },
    ]);

    return materializeMissingTables(ds).then((result) => {
      const create = statements.find((sql) => sql.startsWith('CREATE TABLE')) || '';
      expect(result.created).toEqual(['planning_profiles']);
      // The bug was an enum type name colliding with an integer default.
      expect(create).toContain('"firstSolutionStrategy" integer NOT NULL DEFAULT 15');
      expect(statements.some((sql) => sql.includes('CREATE TYPE'))).toBe(false);
    });
  });

  it('keeps a string enum as a quoted PostgreSQL enum with a quoted default', async () => {
    const { ds, statements } = fakeDataSource('widgets', [
      {
        databaseName: 'size',
        type: 'enum',
        enum: ['small', 'large'],
        default: 'small',
        isNullable: false,
      },
    ]);
    await materializeMissingTables(ds);
    const create = statements.find((sql) => sql.startsWith('CREATE TABLE')) || '';
    expect(create).toContain('"size" "widgets_size_enum" NOT NULL DEFAULT \'small\'');
  });

  it('never alters or drops an existing table', async () => {
    const statements: string[] = [];
    const ds = {
      query: async (sql: string) => {
        statements.push(sql);
        return [{ tablename: 'planning_profiles' }];
      },
      entityMetadatas: [{ tableName: 'planning_profiles', columns: [{ databaseName: 'id', type: 'uuid' }], primaryColumns: [{ databaseName: 'id' }] }],
    } as unknown as DataSource;
    const result = await materializeMissingTables(ds);
    expect(result.created).toEqual([]);
    expect(statements.some((sql) => /ALTER|DROP/i.test(sql))).toBe(false);
  });

  it('maps the basic column types the entities use', () => {
    expect(pgColType({ type: 'uuid' })).toBe('uuid');
    expect(pgColType({ type: 'int' })).toBe('integer');
    expect(pgColType({ type: 'varchar', length: 5 })).toBe('varchar(5)');
    expect(pgColType({ type: 'numeric' })).toBe('numeric');
    expect(pgColType({ type: 'timestamptz' })).toBe('timestamptz');
    expect(pgColType({ type: 'jsonb' })).toBe('jsonb');
  });
});
