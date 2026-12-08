import { getTableColumns, getTableName, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { apartments, auditLogs, rolePermissions, users } from './schema.ts';

type TableName = 'apartments' | 'users' | 'audit_logs' | 'role_permissions';
type Row = Record<string, unknown>;

interface StoreState {
  apartments: Row[];
  users: Row[];
  audit_logs: Row[];
  role_permissions: Row[];
  seq: {
    apartments: number;
    users: number;
    audit_logs: number;
  };
}

const TABLE_REGISTRY: Record<string, PgTable> = {
  apartments,
  users,
  audit_logs: auditLogs,
  role_permissions: rolePermissions,
};

const COL_MAP_CACHE = new Map<string, Map<string, string>>();

function getColumnSqlToJsMap(table: PgTable): Map<string, string> {
  const tName = getTableName(table);
  let cached = COL_MAP_CACHE.get(tName);
  if (!cached) {
    cached = new Map<string, string>();
    const cols = getTableColumns(table);
    for (const [jsKey, col] of Object.entries(cols)) {
      cached.set((col as PgColumn).name, jsKey);
    }
    COL_MAP_CACHE.set(tName, cached);
  }
  return cached;
}

function getColumnJsKey(col: unknown): string | null {
  if (!col || typeof col !== 'object') return null;
  const maybeCol = col as { name?: string; table?: PgTable };
  if (maybeCol.table && maybeCol.name) {
    const map = getColumnSqlToJsMap(maybeCol.table);
    return map.get(maybeCol.name) ?? maybeCol.name;
  }
  return maybeCol.name ?? null;
}

function isSqlObject(val: unknown): val is SQL {
  return Boolean(
    val &&
      typeof val === 'object' &&
      Array.isArray((val as { queryChunks?: unknown[] }).queryChunks)
  );
}

function isStringChunk(val: unknown): val is { value: string[] } {
  return Boolean(
    val &&
      typeof val === 'object' &&
      val.constructor?.name === 'StringChunk' &&
      Array.isArray((val as { value?: unknown }).value)
  );
}

function isParam(val: unknown): val is { value: unknown } {
  return Boolean(
    val && typeof val === 'object' && val.constructor?.name === 'Param'
  );
}

function isColumn(val: unknown): val is PgColumn {
  return Boolean(
    val &&
      typeof val === 'object' &&
      'name' in val &&
      'table' in val &&
      !isSqlObject(val)
  );
}

function evaluateCondition(cond: unknown, row: Row): boolean {
  if (!cond) return true;
  if (!isSqlObject(cond)) return true;

  const chunks = (cond as unknown as { queryChunks: unknown[] }).queryChunks;

  // Unwrap parenthesized expression like ['(', innerSql, ')']
  if (
    chunks.length === 3 &&
    isStringChunk(chunks[0]) &&
    chunks[0].value.join('') === '(' &&
    isStringChunk(chunks[2]) &&
    chunks[2].value.join('') === ')'
  ) {
    return evaluateCondition(chunks[1], row);
  }

  // Handle AND / OR combined SQL chunks
  const stringTokens = chunks
    .filter(isStringChunk)
    .map((c) => c.value.join(''));

  if (stringTokens.some((t) => t === ' and ')) {
    const subExprs = chunks.filter((c) => isSqlObject(c));
    return subExprs.every((sub) => evaluateCondition(sub, row));
  }
  if (stringTokens.some((t) => t === ' or ')) {
    const subExprs = chunks.filter((c) => isSqlObject(c));
    return subExprs.some((sub) => evaluateCondition(sub, row));
  }

  // Handle binary column comparisons: eq, ne, inArray
  const colChunk = chunks.find(isColumn);
  if (colChunk) {
    const jsKey = getColumnJsKey(colChunk);
    if (!jsKey) return true;
    const rowVal = row[jsKey];

    const op = stringTokens.find((t) => t.trim().length > 0)?.trim() ?? '';

    if (op === '=') {
      const paramChunk = chunks.find(isParam);
      return rowVal === paramChunk?.value;
    }
    if (op === '<>' || op === '!=') {
      const paramChunk = chunks.find(isParam);
      return rowVal !== paramChunk?.value;
    }
    if (op === 'in') {
      const arrChunk = chunks.find((c) => Array.isArray(c)) as unknown[] | undefined;
      if (!arrChunk) return false;
      const values = arrChunk.map((item) =>
        isParam(item) ? item.value : item
      );
      return values.includes(rowVal);
    }
    if (op === 'is null') {
      return rowVal === null || rowVal === undefined;
    }
    if (op === 'is not null') {
      return rowVal !== null && rowVal !== undefined;
    }
  }

  return true;
}

function isCountSql(val: unknown): boolean {
  if (!isSqlObject(val)) return false;
  const chunks = (val as unknown as { queryChunks: unknown[] }).queryChunks;
  return chunks.some(
    (c) => isStringChunk(c) && c.value.join('').toLowerCase().includes('count(')
  );
}

function parseOrderBy(orderExpr: unknown): { key: string; dir: 'asc' | 'desc' } | null {
  if (!isSqlObject(orderExpr)) return null;
  const chunks = (orderExpr as unknown as { queryChunks: unknown[] }).queryChunks;
  const colChunk = chunks.find(isColumn);
  const key = getColumnJsKey(colChunk);
  if (!key) return null;
  const text = chunks
    .filter(isStringChunk)
    .map((c) => c.value.join('').toLowerCase())
    .join('');
  return {
    key,
    dir: text.includes('desc') ? 'desc' : 'asc',
  };
}

function cloneRow<T extends Row>(row: T): T {
  return { ...row };
}

function applyDefaults(tableName: TableName, input: Row): Row {
  const now = new Date();
  if (tableName === 'apartments') {
    return {
      etage: '',
      occupantNom: '',
      telephone: '',
      sousCompteurSerie: '',
      coefficient: '1.0000',
      indexDepart: null,
      indexCourant: null,
      departStatut: 'a_saisir',
      departSaisiParUid: null,
      departValideParUid: null,
      departConfirmeParUid: null,
      departContestationMotif: '',
      statutOccupation: 'occupe',
      poids: 100,
      pvAgRef: '',
      soldeElectricite: '0.00',
      soldeAppelsFonds: '0.00',
      peutSaisirIndex: false,
      updatedAt: now,
      ...input,
    };
  }
  if (tableName === 'users') {
    return {
      username: null,
      phone: '',
      email: '',
      displayName: '',
      passwordHash: null,
      mustChangePassword: false,
      role: 'occupant',
      apartmentId: null,
      blocReferent: null,
      canViewDetailedBalances: false,
      isActive: true,
      createdAt: now,
      ...input,
    };
  }
  if (tableName === 'audit_logs') {
    return {
      apartmentId: null,
      createdAt: now,
      ...input,
    };
  }
  return {
    canCollectPayments: false,
    canManageExpenses: false,
    canEditApartments: false,
    canManageOccupation: false,
    canValidateIndex: false,
    canViewDetailedBalances: false,
    canManageTreasury: false,
    canViewJournal: false,
    updatedAt: now,
    ...input,
  };
}

function findConflictRow(
  tableName: TableName,
  rows: Row[],
  candidate: Row,
  targetCols?: string[]
): Row | undefined {
  if (targetCols && targetCols.length > 0) {
    return rows.find((r) => targetCols.every((k) => r[k] === candidate[k]));
  }
  if (tableName === 'role_permissions') {
    return rows.find((r) => r.role === candidate.role);
  }
  if (tableName === 'users') {
    return rows.find(
      (r) =>
        (candidate.uid !== undefined && r.uid === candidate.uid) ||
        (candidate.username !== null &&
          candidate.username !== undefined &&
          r.username === candidate.username)
    );
  }
  if (tableName === 'apartments') {
    return rows.find(
      (r) =>
        (candidate.lotOrder !== undefined && r.lotOrder === candidate.lotOrder) ||
        (r.bloc === candidate.bloc && r.numero === candidate.numero)
    );
  }
  return undefined;
}

export function createMockDrizzleDb() {
  const store: StoreState = {
    apartments: [],
    users: [],
    audit_logs: [],
    role_permissions: [],
    seq: {
      apartments: 1,
      users: 1,
      audit_logs: 1,
    },
  };

  function getTableRows(table: PgTable): { name: TableName; rows: Row[] } {
    const tName = getTableName(table) as TableName;
    if (!TABLE_REGISTRY[tName]) {
      throw new Error(`Mock DB: unknown table "${tName}"`);
    }
    return { name: tName, rows: store[tName] };
  }

  function snapshotStore(): StoreState {
    return {
      apartments: store.apartments.map(cloneRow),
      users: store.users.map(cloneRow),
      audit_logs: store.audit_logs.map(cloneRow),
      role_permissions: store.role_permissions.map(cloneRow),
      seq: { ...store.seq },
    };
  }

  function restoreStore(snap: StoreState) {
    store.apartments = snap.apartments;
    store.users = snap.users;
    store.audit_logs = snap.audit_logs;
    store.role_permissions = snap.role_permissions;
    store.seq = snap.seq;
  }

  const coreDb = {
    select(fields?: Record<string, unknown>) {
      let targetTable: PgTable | null = null;
      let whereCond: unknown = null;
      let orderList: Array<{ key: string; dir: 'asc' | 'desc' }> = [];
      let limitCount: number | null = null;

      const execute = async () => {
        if (!targetTable) return [];
        const { rows } = getTableRows(targetTable);
        let result = rows.filter((r) => evaluateCondition(whereCond, r));

        if (orderList.length > 0) {
          result = [...result].sort((a, b) => {
            for (const ord of orderList) {
              const av = a[ord.key];
              const bv = b[ord.key];
              if (av === bv) continue;
              if (av === null || av === undefined) return ord.dir === 'asc' ? -1 : 1;
              if (bv === null || bv === undefined) return ord.dir === 'asc' ? 1 : -1;
              const cmp =
                av instanceof Date && bv instanceof Date
                  ? av.getTime() - bv.getTime()
                  : typeof av === 'number' && typeof bv === 'number'
                    ? av - bv
                    : String(av).localeCompare(String(bv));
              if (cmp !== 0) return ord.dir === 'asc' ? cmp : -cmp;
            }
            return 0;
          });
        }

        if (limitCount !== null) {
          result = result.slice(0, limitCount);
        }

        if (!fields) {
          return result.map(cloneRow);
        }

        const entries = Object.entries(fields);
        const hasCount = entries.some(([, v]) => isCountSql(v));
        if (hasCount) {
          const out: Row = {};
          for (const [alias, expr] of entries) {
            if (isCountSql(expr)) {
              out[alias] = result.length;
            }
          }
          return [out];
        }

        return result.map((row) => {
          const projected: Row = {};
          for (const [alias, expr] of entries) {
            const key = getColumnJsKey(expr);
            projected[alias] = key ? row[key] : undefined;
          }
          return projected;
        });
      };

      const builder = {
        from(table: PgTable) {
          targetTable = table;
          return builder;
        },
        where(cond: unknown) {
          whereCond = cond;
          return builder;
        },
        orderBy(...orders: unknown[]) {
          orderList = orders
            .map(parseOrderBy)
            .filter((o): o is { key: string; dir: 'asc' | 'desc' } => Boolean(o));
          return builder;
        },
        limit(n: number) {
          limitCount = n;
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    insert(table: PgTable) {
      let pendingValues: Row[] = [];
      let conflictMode: 'error' | 'nothing' | 'update' = 'error';
      let conflictTargetKeys: string[] = [];
      let conflictSet: Row = {};

      const execute = async () => {
        const { name, rows } = getTableRows(table);
        const affected: Row[] = [];

        for (const raw of pendingValues) {
          const withDefaults = applyDefaults(name, raw);
          const conflict = findConflictRow(
            name,
            rows,
            withDefaults,
            conflictTargetKeys.length > 0 ? conflictTargetKeys : undefined
          );

          if (conflict) {
            if (conflictMode === 'nothing') {
              continue;
            }
            if (conflictMode === 'update') {
              for (const [k, v] of Object.entries(conflictSet)) {
                if (v !== undefined) {
                  conflict[k] = v;
                }
              }
              affected.push(cloneRow(conflict));
              continue;
            }
            throw new Error(`Duplicate key value violates unique constraint on ${name}`);
          }

          const newRow = { ...withDefaults };
          if (name === 'apartments' || name === 'users' || name === 'audit_logs') {
            if (newRow.id === undefined) {
              newRow.id = store.seq[name]++;
            }
          }
          rows.push(newRow);
          affected.push(cloneRow(newRow));
        }

        return affected;
      };

      const builder = {
        values(vals: Row | Row[]) {
          pendingValues = Array.isArray(vals) ? vals : [vals];
          return builder;
        },
        onConflictDoNothing() {
          conflictMode = 'nothing';
          return builder;
        },
        onConflictDoUpdate(opts: { target: unknown; set: Row }) {
          conflictMode = 'update';
          const targets = Array.isArray(opts.target) ? opts.target : [opts.target];
          conflictTargetKeys = targets
            .map(getColumnJsKey)
            .filter((k): k is string => Boolean(k));
          conflictSet = opts.set || {};
          return builder;
        },
        returning() {
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    update(table: PgTable) {
      let updates: Row = {};
      let whereCond: unknown = null;

      const execute = async () => {
        const { rows } = getTableRows(table);
        const updatedRows: Row[] = [];
        for (const row of rows) {
          if (evaluateCondition(whereCond, row)) {
            for (const [k, v] of Object.entries(updates)) {
              if (v !== undefined) {
                row[k] = v;
              }
            }
            updatedRows.push(cloneRow(row));
          }
        }
        return updatedRows;
      };

      const builder = {
        set(vals: Row) {
          updates = vals || {};
          return builder;
        },
        where(cond: unknown) {
          whereCond = cond;
          return builder;
        },
        returning() {
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    delete(table: PgTable) {
      let whereCond: unknown = null;

      const execute = async () => {
        const { name, rows } = getTableRows(table);
        const kept: Row[] = [];
        const removed: Row[] = [];
        for (const row of rows) {
          if (evaluateCondition(whereCond, row)) {
            removed.push(cloneRow(row));
          } else {
            kept.push(row);
          }
        }
        store[name] = kept;
        return removed;
      };

      const builder = {
        where(cond: unknown) {
          whereCond = cond;
          return builder;
        },
        returning() {
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },
  };

  return {
    ...coreDb,
    async transaction<T>(fn: (tx: typeof coreDb) => Promise<T>): Promise<T> {
      const snap = snapshotStore();
      try {
        return await fn(coreDb);
      } catch (err) {
        restoreStore(snap);
        throw err;
      }
    },
  };
}
