/** Local stand-in for Supabase and ScrapeCreators. It covers only what this app uses, and is never deployed. */
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const root = resolve(import.meta.dirname, '..');
export const publishableKey = 'sb_publishable_local';
export const samplePassword = 'password123';
export const sampleLogins = { agency: 'agency@example.com', creator: 'alex@example.com', brand: 'brand@example.com' };

type Claims = { sub?: string; email?: string; role: string; exp?: number };
type User = { id: string; email: string; password: string | null; reset_version: number; created_at: string; email_confirmed_at: string | null };
type Mail = { to: string; subject: string; link: string; at: string };
type Reply = { status?: number; body?: unknown; headers?: Record<string, string>; raw?: Buffer | string };
class HttpError extends Error { constructor(public status: number, message: string, public code = 'local_error') { super(message); } }

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const hash = (password: string, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
const matches = (password: string, stored: string | null) => {
  if (!stored) return false;
  return timingSafeEqual(Buffer.from(hash(password, stored.split(':')[0])), Buffer.from(stored));
};

export async function startBackend(options: { dataDir?: string; port?: number; appUrl?: string; seed?: boolean } = {}) {
  const { dataDir, port = 54321, appUrl = 'http://localhost:3000', seed = true } = options;
  if (dataDir) mkdirSync(join(dataDir, 'files'), { recursive: true });
  const db = new PGlite({ ...(dataDir ? { dataDir: join(dataDir, 'db') } : {}), extensions: { pgcrypto } });
  await prepare(db, seed);

  const secretFile = dataDir && join(dataDir, 'session-secret');
  if (secretFile && !existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('hex'), { mode: 0o600 });
  const secret = secretFile ? readFileSync(secretFile, 'utf8') : randomBytes(32).toString('hex');
  const serviceKey = `sb_secret_${randomBytes(24).toString('hex')}`;
  const files = new Map<string, Buffer>();
  const mailbox: Mail[] = [];

  const sign = (claims: object, seconds: number) => {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const text = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ ...claims, exp: Math.floor(Date.now() / 1000) + seconds })}`;
    return `${text}.${createHmac('sha256', secret).update(text).digest('base64url')}`;
  };
  const verify = (token: string): any => {
    const [head, body, signature = ''] = token.split('.');
    const expected = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
    if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new HttpError(401, 'Invalid session', 'bad_jwt');
    const claims = JSON.parse(Buffer.from(body!, 'base64url').toString());
    if (claims.exp < Date.now() / 1000) throw new HttpError(401, 'Session expired', 'bad_jwt');
    return claims;
  };

  const findUser = async (field: 'id' | 'email', value: string) =>
    (await db.query<User>(`select * from auth.users where ${field}::text = $1`, [value])).rows[0];
  const publicUser = (user: User) => ({
    id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, created_at: user.created_at,
    email_confirmed_at: user.email_confirmed_at, app_metadata: { provider: 'email' }, user_metadata: {}, identities: [],
  });
  const session = async (user: User) => {
    await db.query('update auth.users set last_sign_in_at = now() where id = $1', [user.id]);
    return {
      access_token: sign({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', use: 'access' }, 3600),
      refresh_token: sign({ sub: user.id, use: 'refresh', v: user.reset_version }, 30 * 86400),
      token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: publicUser(user),
    };
  };
  const claimsFor = (req: IncomingMessage): Claims => {
    if (req.headers['apikey'] === serviceKey) return { role: 'service_role' };
    if (req.headers['apikey'] !== publishableKey) throw new HttpError(401, 'Invalid API key');
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token || token === publishableKey) return { role: 'anon' };
    const claims = verify(token);
    if (claims.use !== 'access') throw new HttpError(401, 'Invalid session', 'bad_jwt');
    return claims;
  };
  /** Runs a query as the caller, so row level security and grants apply just as they do online. */
  const asCaller = <T>(claims: Claims, run: (tx: Transaction) => Promise<T>) => db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.exec(`set local role ${{ anon: 'anon', authenticated: 'authenticated', service_role: 'service_role' }[claims.role] ?? 'anon'}`);
    return run(tx);
  });

  /** Nothing is emailed. The link appears at /mail instead. */
  const sendMail = (user: User, subject: string, type: string, redirect: string) => {
    const target = new URL(redirect || appUrl);
    if (target.origin !== new URL(appUrl).origin) throw new HttpError(400, 'Links can only open the local app');
    const token = sign({ sub: user.id, use: 'mail', type, redirect: target.toString(), v: user.reset_version }, 3600);
    mailbox.unshift({ to: user.email, subject, link: `http://127.0.0.1:${actualPort()}/auth/v1/verify?token=${token}`, at: new Date().toISOString() });
    console.log(`[mail] "${subject}" for ${user.email}: open http://127.0.0.1:${actualPort()}/mail`);
  };

  async function auth(path: string, req: IncomingMessage, url: URL, body: any): Promise<Reply> {
    const email = String(body?.email ?? '').trim().toLowerCase();
    const redirect = url.searchParams.get('redirect_to') ?? '';
    if (path === 'signup') {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(422, 'Enter a valid email address');
      if (String(body.password ?? '').length < 8) throw new HttpError(422, 'Use at least 8 characters.', 'weak_password');
      if (await findUser('email', email)) throw new HttpError(422, 'User already registered', 'user_already_exists');
      const { rows } = await db.query<User>('insert into auth.users(email, password, email_confirmed_at) values ($1, $2, now()) returning *', [email, hash(body.password)]);
      return { body: await session(rows[0]!) };
    }
    if (path === 'token' && url.searchParams.get('grant_type') === 'password') {
      const user = await findUser('email', email);
      if (!user || !matches(String(body.password), user.password)) throw new HttpError(400, 'Invalid login credentials', 'invalid_credentials');
      return { body: await session(user) };
    }
    if (path === 'token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const claims = verify(String(body.refresh_token));
      const user = claims.use === 'refresh' ? await findUser('id', claims.sub) : undefined;
      if (!user || user.reset_version !== claims.v) throw new HttpError(400, 'Invalid Refresh Token', 'refresh_token_not_found');
      return { body: await session(user) };
    }
    if (path === 'recover' || path === 'otp') {
      const user = await findUser('email', email);
      if (user) sendMail(user, path === 'otp' ? 'Your sign-in link' : 'Reset your password', path === 'otp' ? 'magiclink' : 'recovery', redirect);
      return { body: {} };
    }
    if (path === 'verify') {
      const claims = verify(url.searchParams.get('token') ?? '');
      const user = claims.use === 'mail' ? await findUser('id', claims.sub) : undefined;
      if (!user || user.reset_version !== claims.v) throw new HttpError(401, 'This link has expired');
      const { user: _user, ...tokens } = await session(user);
      const hashPart = new URLSearchParams({ ...Object.fromEntries(Object.entries(tokens).map(([k, v]) => [k, String(v)])), type: claims.type });
      return { status: 302, headers: { location: `${claims.redirect}#${hashPart}` } };
    }
    if (path === 'logout') return { status: 204 };
    if (path === 'user') {
      const claims = claimsFor(req);
      const user = claims.sub ? await findUser('id', claims.sub) : undefined;
      if (!user) throw new HttpError(401, 'Sign in first', 'session_not_found');
      if (req.method !== 'PUT') return { body: publicUser(user) };
      if (body.password !== undefined) {
        if (body.current_password !== undefined && !matches(String(body.current_password), user.password)) throw new HttpError(400, 'Current password is wrong', 'invalid_credentials');
        if (String(body.password).length < 8) throw new HttpError(422, 'Use at least 8 characters.', 'weak_password');
        // Changing the version ends other sessions and unused email links. This tab keeps working until its token expires.
        await db.query('update auth.users set password = $1, reset_version = reset_version + 1 where id = $2', [hash(body.password), user.id]);
      }
      if (email && email !== user.email) {
        if (await findUser('email', email)) throw new HttpError(422, 'This email is already in use', 'email_exists');
        await db.query('update auth.users set email = $1 where id = $2', [email, user.id]);
      }
      return { body: publicUser((await findUser('id', user.id))!) };
    }
    throw new HttpError(404, `The local copy does not support auth/${path}`);
  }

  async function rest(path: string, req: IncomingMessage, url: URL, body: any): Promise<Reply> {
    const claims = claimsFor(req);
    if (path.startsWith('rpc/')) return { body: await asCaller(claims, (tx) => callFunction(tx, path.slice(4), body ?? {})) };
    const table = `public.${quote(path)}`;
    const values: string[] = [];
    const where: string[] = [];
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'offset', 'limit', 'columns'].includes(key)) continue;
      if (!value.startsWith('eq.')) throw new HttpError(400, `The local copy does not support the filter ${key}=${value}`);
      where.push(`${quote(key)}::text = $${values.push(value.slice(3))}`);
    }
    const filter = where.length ? ` where ${where.join(' and ')}` : '';
    return asCaller(claims, async (tx): Promise<Reply> => {
      if (req.method === 'GET') {
        if ((url.searchParams.get('select') ?? '*') !== '*') throw new HttpError(400, 'The local copy only supports select(*)');
        const order = (url.searchParams.get('order') ?? '').split(',').filter(Boolean)
          .map((item) => `${quote(item.split('.')[0]!)} ${item.includes('.desc') ? 'desc' : 'asc'}`).join(', ');
        const limit = Math.min(Number(url.searchParams.get('limit') ?? 1000), 1000);
        const { rows } = await tx.query<{ rows: unknown[] }>(
          `select coalesce(json_agg(x), '[]') as rows from (select * from ${table}${filter}${order && ` order by ${order}`} limit ${limit} offset ${Number(url.searchParams.get('offset') ?? 0)}) x`, values);
        const found = rows[0]!.rows;
        if (!req.headers.accept?.includes('vnd.pgrst.object')) return { body: found };
        if (found.length !== 1) throw new HttpError(406, 'Expected exactly one row', 'PGRST116');
        return { body: found[0] };
      }
      const rows: Record<string, unknown>[] = Array.isArray(body) ? body : [body];
      const columns = Object.keys(rows[0] ?? {}).map(quote).join(', ');
      if (!columns) throw new HttpError(400, 'Nothing to save');
      if (req.method === 'POST') {
        await tx.query(`insert into ${table} (${columns}) select ${columns} from json_populate_recordset(null::${table}, $1::json)`, [JSON.stringify(rows)]);
        return { status: 201 };
      }
      if (req.method === 'PATCH' && filter) {
        const source = `json_populate_record(null::${table}, $${values.push(JSON.stringify(body))}::json)`;
        await tx.query(`update ${table} set (${columns}) = (select ${columns} from ${source})${filter}`, values);
        return { status: 204 };
      }
      throw new HttpError(405, `The local copy does not support ${req.method} on ${path}`);
    });
  }

  async function storage(path: string, req: IncomingMessage, url: URL, raw: Buffer): Promise<Reply> {
    const signed = /^object\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (signed && req.method === 'GET') {
      const claims = verify(url.searchParams.get('token') ?? '');
      if (claims.use !== 'file' || claims.path !== `${signed[1]}/${signed[2]}`) throw new HttpError(400, 'Invalid link');
      const file = dataDir ? readFileSync(join(dataDir, 'files', claims.file)) : files.get(claims.file)!;
      return { raw: file, headers: { 'content-type': claims.mime, 'content-security-policy': 'sandbox', 'x-content-type-options': 'nosniff' } };
    }
    const claims = claimsFor(req);
    if (signed) {
      const { rows } = await asCaller(claims, (tx) => tx.query<{ id: string; mime: string }>('select id, mime from storage.objects where bucket_id = $1 and name = $2', [signed[1], signed[2]]));
      if (!rows[0]) throw new HttpError(404, 'Object not found');
      const token = sign({ use: 'file', path: `${signed[1]}/${signed[2]}`, file: rows[0].id, mime: rows[0].mime }, Number(JSON.parse(raw.toString() || '{}').expiresIn ?? 300));
      return { body: { signedURL: `/${path.split('/').map(encodeURIComponent).join('/')}?token=${token}` } };
    }
    const upload = /^object\/([^/]+)\/(.+)$/.exec(path);
    if (upload && req.method === 'POST') {
      const type = req.headers['content-type'] ?? 'application/octet-stream';
      let content = raw, mime = type;
      if (type.startsWith('multipart/form-data')) {
        ({ content, mime } = filePart(raw, type));
      }
      const id = randomUUID();
      await asCaller(claims, (tx) => tx.query('insert into storage.objects(id, bucket_id, name, owner, mime) values ($1, $2, $3, $4, $5)', [id, upload[1], upload[2], claims.sub ?? null, mime]));
      if (dataDir) writeFileSync(join(dataDir, 'files', id), content); else files.set(id, content);
      return { body: { Id: id, Key: `${upload[1]}/${upload[2]}` } };
    }
    throw new HttpError(404, `The local copy does not support storage/${path}`);
  }

  /** Practice numbers in ScrapeCreators' format. They are made up and grow a little on every check. */
  async function practiceStats(path: string, url: URL): Promise<Reply> {
    const link = url.searchParams.get('url') ?? '';
    const id = new URL(link).pathname.split('/').filter(Boolean).at(-1)!;
    const { rows } = await db.query<{ views: number; handle: string }>(
      `select v.views, case v.platform when 'tiktok' then c.tiktok else c.instagram end as handle
       from deliverables v join deals d on d.id = v.deal_id join creators c on c.id = d.creator_id
       where v.stage = 'live' and v.live_url like '%' || $1 || '%' limit 1`, [id]);
    if (!rows[0]) return { status: 404, body: { message: 'Post not found' } };
    const author = /^\/@([\w.-]+)/.exec(new URL(link).pathname)?.[1] ?? (rows[0].handle ?? '').replace(/^@/, '');
    const views = Math.round(Math.max(Number(rows[0].views), 5000) * 1.07) + 37;
    const count = (share: number) => Math.round(views * share);
    if (path.includes('tiktok')) return { body: { aweme_detail: { aweme_id: id, author: { unique_id: author }, statistics: {
      play_count: views, digg_count: count(0.08), comment_count: count(0.004), share_count: count(0.005), collect_count: count(0.009) } } } };
    return { body: { data: { xdt_shortcode_media: { shortcode: id, owner: { username: author }, video_play_count: views,
      edge_media_preview_like: { count: count(0.06) }, edge_media_to_parent_comment: { count: count(0.003) } } } } };
  }

  const mailPage = () => {
    const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const items = mailbox.map((m) => `<li><b>${safe(m.subject)}</b> for ${safe(m.to)} <small>${m.at}</small><br><a href="${safe(m.link)}">Open link</a></li>`).join('');
    return `<!doctype html><title>Local mailbox</title><body style="font:16px system-ui;max-width:640px;margin:48px auto"><h1>Local mailbox</h1><p>Emails the app would have sent. Nothing leaves this computer.</p><ul>${items || '<li>No messages yet.</li>'}</ul>`;
  };

  async function handle(req: IncomingMessage): Promise<Reply> {
    const url = new URL(req.url!, 'http://local');
    const [, area, version, ...rest_] = url.pathname.split('/').map(decodeURIComponent);
    const path = rest_.join('/');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > 52 * 1024 * 1024) throw new HttpError(413, 'Files must be 50 MB or smaller.'); chunks.push(chunk); }
    const raw = Buffer.concat(chunks);
    if (area === 'mail') return { raw: mailPage(), headers: { 'content-type': 'text/html; charset=utf-8' } };
    if (area === 'practice-stats') return practiceStats(url.pathname, url);
    if (area === 'storage' && version === 'v1') return storage(path, req, url, raw);
    const body = raw.length ? JSON.parse(raw.toString()) : undefined;
    if (area === 'auth' && version === 'v1') return auth(path, req, url, body);
    if (area === 'rest' && version === 'v1') return rest(path, req, url, body);
    throw new HttpError(404, 'Not found');
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    // Only the local app may read replies in a browser.
    const cors = { 'access-control-allow-origin': appUrl, 'access-control-allow-headers': String(req.headers['access-control-request-headers'] ?? '*'), 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', vary: 'origin' };
    if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
    let reply: Reply;
    try { reply = await handle(req); }
    catch (error: any) {
      const code = String(error.code ?? 'local_error');
      const status = error instanceof HttpError ? error.status : code === '42501' ? 403 : /^[0-9A-Z]{5}$/.test(code) ? 400 : 500;
      if (status === 500) console.error('[local backend]', error);
      reply = { status, body: { code, error_code: code, message: error.message, msg: error.message, details: error.detail ?? null, hint: error.hint ?? null } };
    }
    res.writeHead(reply.status ?? 200, { ...cors, 'content-type': 'application/json', ...reply.headers });
    res.end(reply.raw ?? (reply.body === undefined ? undefined : JSON.stringify(reply.body)));
  });
  const actualPort = () => (server.address() as { port: number }).port;
  await new Promise<void>((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', done); });

  return {
    db, serviceKey, url: `http://127.0.0.1:${actualPort()}`,
    close: async () => { server.closeAllConnections(); await new Promise((done) => server.close(done)); await db.close(); },
  };
}

/** Reads the uploaded file by hand: Supabase sends it in a field with no name, which Bun's own reader skips. */
function filePart(raw: Buffer, type: string) {
  const boundary = `--${/boundary="?([^";]+)/.exec(type)?.[1]}`;
  for (let start = raw.indexOf(boundary); start >= 0;) {
    const next = raw.indexOf(`\r\n${boundary}`, start + boundary.length);
    if (next < 0) break;
    const bodyStart = raw.indexOf('\r\n\r\n', start) + 4;
    const head = raw.subarray(start, bodyStart).toString();
    if (/filename=/i.test(head)) return { content: raw.subarray(bodyStart, next), mime: /content-type:\s*([^\r\n]+)/i.exec(head)?.[1] ?? 'application/octet-stream' };
    start = next + 2;
  }
  throw new HttpError(400, 'No file in the upload');
}

/** Builds the arguments the way PostgREST does, so types and defaults behave the same. */
async function callFunction(tx: Transaction, name: string, args: Record<string, unknown>) {
  const { rows } = await tx.query<{ retset: boolean; void: boolean; row: boolean; args: { name: string; type: string }[] }>(
    `select p.proretset as retset, p.prorettype = 'void'::regtype as void, t.typtype in ('c') or p.prorettype = 'record'::regtype as row,
       (select coalesce(json_agg(json_build_object('name', p.proargnames[i], 'type', format_type(p.proargtypes[i - 1], null)) order by i), '[]') from generate_series(1, p.pronargs) i) as args
     from pg_proc p join pg_type t on t.oid = p.prorettype where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name]);
  const keys = Object.keys(args);
  const found = rows.find((row) => keys.every((key) => row.args.some((arg) => arg.name === key)));
  if (!found) throw new HttpError(404, `Could not find the function public.${name}(${keys.join(', ')})`, 'PGRST202');
  const used = found.args.filter((arg) => keys.includes(arg.name));
  const source = used.length ? `json_to_record($1::json) as a(${used.map((arg) => `${quote(arg.name)} ${arg.type}`).join(', ')}), ` : '';
  const call = `public.${quote(name)}(${used.map((arg) => `${quote(arg.name)} => a.${quote(arg.name)}`).join(', ')})`;
  const params = used.length ? [JSON.stringify(args)] : [];
  if (found.void) { await tx.query(`select x::text from ${source}lateral ${call} x`, params); return null; }
  const result = found.retset ? `coalesce(json_agg(x), '[]')` : 'to_json(x)';
  const { rows: out } = await tx.query<{ result: unknown }>(`select ${result} as result from ${source}lateral ${call} x`, params);
  return out[0]?.result ?? null;
}

/** Creates the database on first use, then applies any new migrations. */
async function prepare(db: PGlite, seed: boolean) {
  const { rows } = await db.query<{ ready: boolean }>("select to_regclass('local.migrations') is not null as ready");
  const isNew = !rows[0]!.ready;
  if (isNew) await db.transaction((tx) => tx.exec(readFileSync(join(root, 'local/platform.sql'), 'utf8')));
  const folder = join(root, 'supabase/migrations');
  const done = new Set((await db.query<{ name: string }>('select name from local.migrations')).rows.map((row) => row.name));
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(join(folder, name), 'utf8'));
      await tx.query('insert into local.migrations values ($1)', [name]);
    });
  }
  await db.exec('reset search_path');
  if (!seed || (await db.query('select 1 from auth.users limit 1')).rows.length) return;
  await db.transaction(async (tx) => {
    const add = async (email: string) => (await tx.query<{ id: string }>('insert into auth.users(email, password, email_confirmed_at) values ($1, $2, now()) returning id', [email, hash(samplePassword)])).rows[0]!.id;
    // The first account becomes the workspace owner.
    await add(sampleLogins.agency);
    const creator = await add(sampleLogins.creator), brand = await add(sampleLogins.brand);
    await tx.exec(readFileSync(join(root, 'supabase/seed.sql'), 'utf8').replace('set search_path=public;', 'set local search_path=public;'));
    await tx.query("insert into creator_logins(creator_id, user_id) values ('20000000-0000-0000-0000-000000000001', $1)", [creator]);
    await tx.query("insert into brand_logins(client_id, user_id) values ('10000000-0000-0000-0000-000000000001', $1)", [brand]);
  });
}
