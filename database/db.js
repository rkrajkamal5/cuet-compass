import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

let clientType = env.dbClient;
let sqliteDb = null;
let pgPool = null;
let mysqlPool = null;

function toPgPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

export async function getDb() {
  if (clientType === 'postgres') {
    if (!pgPool) {
      if (!env.databaseUrl) {
        throw new Error('DATABASE_URL is required when DB_CLIENT=postgres');
      }
      pgPool = new pg.Pool({
        connectionString: env.databaseUrl,
        ssl: env.isProd ? { rejectUnauthorized: false } : false
      });
    }
    return { type: 'postgres', pool: pgPool };
  }

  if (clientType === 'mysql') {
    if (!mysqlPool) {
      mysqlPool = mysql.createPool({
        host: env.mysql.host,
        port: env.mysql.port,
        user: env.mysql.user,
        password: env.mysql.password,
        database: env.mysql.database,
        waitForConnections: true,
        connectionLimit: 10
      });
    }
    return { type: 'mysql', pool: mysqlPool };
  }

  if (!sqliteDb) {
    const dir = path.dirname(env.sqlitePath);
    fs.mkdirSync(dir, { recursive: true });
    sqliteDb = new DatabaseSync(env.sqlitePath);
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
  }
  return { type: 'sqlite', db: sqliteDb };
}

export async function queryAll(sql, params = []) {
  const conn = await getDb();
  if (conn.type === 'postgres') {
    const res = await conn.pool.query(toPgPlaceholders(sql), params);
    return res.rows;
  }
  if (conn.type === 'mysql') {
    const [rows] = await conn.pool.execute(sql, params);
    return rows;
  }
  const stmt = conn.db.prepare(sql);
  return stmt.all(...params);
}

export async function queryOne(sql, params = []) {
  const rows = await queryAll(sql, params);
  return rows[0] || null;
}

export async function execute(sql, params = []) {
  const conn = await getDb();
  if (conn.type === 'postgres') {
    let pgSql = toPgPlaceholders(sql).trim();
    const isInsert = /^insert\s+into/i.test(pgSql) && !/\breturning\b/i.test(pgSql);
    if (isInsert) {
      pgSql += ' RETURNING id';
    }
    const res = await conn.pool.query(pgSql, params);
    return {
      lastInsertRowid: isInsert && res.rows[0]?.id ? Number(res.rows[0].id) : null,
      changes: res.rowCount || 0
    };
  }
  if (conn.type === 'mysql') {
    const [result] = await conn.pool.execute(sql, params);
    return {
      lastInsertRowid: result.insertId || null,
      changes: result.affectedRows || 0
    };
  }
  const stmt = conn.db.prepare(sql);
  const info = stmt.run(...params);
  return {
    lastInsertRowid: info.lastInsertRowid ? Number(info.lastInsertRowid) : null,
    changes: info.changes || 0
  };
}

export async function execSchema(sqlText) {
  const conn = await getDb();
  if (conn.type === 'sqlite') {
    conn.db.exec(sqlText);
    return;
  }
  const statements = sqlText
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) {
    if (conn.type === 'postgres') {
      await conn.pool.query(statement);
    } else if (conn.type === 'mysql') {
      await conn.pool.query(statement);
    }
  }
}

export async function closeDb() {
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (mysqlPool) {
    await mysqlPool.end();
    mysqlPool = null;
  }
}
