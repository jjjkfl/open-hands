import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { setDbAdapter } from './db.js';
import { setJwtSecret } from './lib/util.js';
import { createApp, attachErrorHandler } from './app.js';

function translateSqlForD1(sql) {
  return sql
    .replace(/\bINSERT\s+IGNORE\s+INTO\b/gi, 'INSERT OR IGNORE INTO')
    .replace(
      /ON\s+DUPLICATE\s+KEY\s+UPDATE\s+value\s*=\s*VALUES\(value\),\s*updated_at\s*=\s*VALUES\(updated_at\)/gi,
      'ON CONFLICT(`key`) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    )
    .replace(/CONCAT\(e\.first_name,\s*' ',\s*e\.last_name\)/gi, "(e.first_name || ' ' || e.last_name)")
    .replace(/DATEDIFF\(\?,\s*STR_TO_DATE\(join_date,\s*'%Y-%m-%d'\)\)/gi, '(julianday(?) - julianday(join_date))')
    .replace(/\bSUBSTRING\(/gi, 'SUBSTR(');
}

function cleanParams(params = []) {
  return params.map((p) => (p === undefined ? null : p));
}

function createD1Adapter(getD1) {
  return {
    async all(sql, params = []) {
      const stmt = getD1().prepare(translateSqlForD1(sql));
      const bound = params.length ? stmt.bind(...cleanParams(params)) : stmt;
      const { results } = await bound.all();
      return results ?? [];
    },
    async get(sql, params = []) {
      const stmt = getD1().prepare(translateSqlForD1(sql));
      const bound = params.length ? stmt.bind(...cleanParams(params)) : stmt;
      const row = await bound.first();
      return row ?? undefined;
    },
    async run(sql, params = []) {
      const stmt = getD1().prepare(translateSqlForD1(sql));
      const bound = params.length ? stmt.bind(...cleanParams(params)) : stmt;
      const res = await bound.run();
      return {
        lastInsertRowid: res.meta?.last_row_id ?? 0,
        changes: res.meta?.changes ?? 0,
      };
    },
    async exec(sql) {
      await getD1().exec(translateSqlForD1(sql));
    },
    async transaction(fn) {
      return await fn();
    },
    async close() {},
  };
}

setDbAdapter(createD1Adapter(() => env.DB));

const app = createApp();
app.use((req, res, next) => {
  if (env.JWT_SECRET) setJwtSecret(env.JWT_SECRET);
  next();
});
attachErrorHandler(app);

app.listen(3000);

export default httpServerHandler({ port: 3000 });
