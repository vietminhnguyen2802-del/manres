import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { SCHEMA_SQL } from "./schema";
import { seedDatabase } from "./seed";

export interface QueryClient {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = any>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
}

class DbAdapter implements QueryClient {
  private pool: Pool | null = null;
  private pglite: PGlite | null = null;
  private initPromise: Promise<void> | null = null;
  public mode: "postgres" | "pglite" = "pglite";

  private async ensure(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.init().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
  }

  private async init(): Promise<void> {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (dbUrl) {
      this.mode = "postgres";
      const useSsl = dbUrl.includes("sslmode=require") || dbUrl.includes("neon.tech") || dbUrl.includes("supabase.co");
      this.pool = new Pool({
        connectionString: dbUrl,
        max: 10,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      });
      await this.pool.query(SCHEMA_SQL);
    } else {
      this.mode = "pglite";
      const baseDir = process.env.VERCEL ? "/tmp/lua-hong-pglite" : path.join(process.cwd(), ".data", "pglite");
      fs.mkdirSync(baseDir, { recursive: true });
      this.pglite = new PGlite(baseDir);
      await this.pglite.exec(SCHEMA_SQL);
    }
    await seedDatabase(this.rawClient());
  }

  private rawClient(): QueryClient {
    return {
      query: async <T = any>(sql: string, params: unknown[] = []): Promise<T[]> => {
        if (this.pool) {
          const res = await this.pool.query(sql, params);
          return res.rows as T[];
        }
        const res = await this.pglite!.query(sql, params);
        return res.rows as T[];
      },
      one: async <T = any>(sql: string, params: unknown[] = []): Promise<T | null> => {
        const rows = await this.rawClient().query<T>(sql, params);
        return rows[0] ?? null;
      },
      exec: async (sql: string): Promise<void> => {
        if (this.pool) {
          await this.pool.query(sql);
          return;
        }
        await this.pglite!.exec(sql);
      },
    };
  }

  async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.ensure();
    return this.rawClient().query<T>(sql, params);
  }

  async one<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
    await this.ensure();
    return this.rawClient().one<T>(sql, params);
  }

  async exec(sql: string): Promise<void> {
    await this.ensure();
    return this.rawClient().exec(sql);
  }

  async tx<T>(fn: (c: QueryClient) => Promise<T>): Promise<T> {
    await this.ensure();
    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        const qc: QueryClient = {
          query: async <R = any>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as R[],
          one: async <R = any>(sql: string, params: unknown[] = []) => ((await client.query(sql, params)).rows[0] as R) ?? null,
          exec: async (sql: string) => {
            await client.query(sql);
          },
        };
        const out = await fn(qc);
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }
    return this.pglite!.transaction(async (tx) => {
      const qc: QueryClient = {
        query: async <R = any>(sql: string, params: unknown[] = []) => (await tx.query(sql, params)).rows as R[],
        one: async <R = any>(sql: string, params: unknown[] = []) => ((await tx.query(sql, params)).rows[0] as R) ?? null,
        exec: async (sql: string) => {
          await tx.exec(sql);
        },
      };
      return fn(qc);
    });
  }
}

const g = globalThis as typeof globalThis & { __luaHongDb?: DbAdapter };
export const db = g.__luaHongDb ?? (g.__luaHongDb = new DbAdapter());
