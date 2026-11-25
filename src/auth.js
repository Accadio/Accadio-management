import { ensure, query, output, textField, body } from './shared.js';
import { demoUsers, demoPassword, prepareDemo } from './demo.js';

const encoder = new TextEncoder();
const sessionKey = 'accadio_session';
const duration = 8 * 60 * 60;
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
export const digest = async token => hex(await crypto.subtle.digest('SHA-256', encoder.encode(token)));

export async function hashPassword(password, salt = crypto.randomUUID()) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const hash = await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100_000, hash: 'SHA-256'
  }, key, 256);
  return salt + '.' + hex(hash);
}
function matches(left, right) {
  let difference = left.length ^ right.length;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ (right.charCodeAt(i) || 0);
  return difference === 0;
}
function cookie(request, value, age) {
  const secure = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
  return sessionKey + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (secure ? '; Secure' : '');
}
function requestToken(request) {
  const candidate = (request.headers.get('cookie') ?? '').split(';').map(entry => entry.trim())
    .find(entry => entry.startsWith(sessionKey + '='))?.slice(sessionKey.length + 1);
  return /^[a-f0-9]{64}$/.test(candidate ?? '') ? candidate : null;
}
export async function currentUser(request, env) {
  const token = requestToken(request);
  if (!token) return null;
  return query(env.DB, `SELECT staff.id, staff.name, staff.username, staff.role, staff.is_owner
    FROM sessions JOIN staff ON staff.id=sessions.staff_id
    WHERE sessions.id_hash=? AND sessions.expires_at>? AND staff.active=1 AND (staff.demo=0 OR ?=1)`,
  await digest(token), new Date().toISOString(), Number(env.DEMO_MODE === '1')).first();
}
async function tryLogin(db, key) {
  const now = Date.now();
  const row = await query(db, `INSERT INTO login_attempts (attempt_key,count,resets_at) VALUES (?,1,?)
     ON CONFLICT (attempt_key) DO UPDATE SET count=CASE WHEN resets_at<=? THEN 1 ELSE count+1 END,
     resets_at=CASE WHEN resets_at<=? THEN excluded.resets_at ELSE resets_at END RETURNING count`,
  key, now + 900_000, now, now).first();
  ensure(row.count <= 12, 'Too many attempts. Try again in 15 minutes.', 429);
}
export async function signIn(request, env) {
  const db = env.DB;
  const data = await body(request);
  const username = textField(data.username, 80, true).toLowerCase();
  const password = textField(data.password, 160, true);
  const attemptKey = await digest(username + ':' + (request.headers.get('cf-connecting-ip') ?? 'local'));
  await tryLogin(db, attemptKey);
  if (env.DEMO_MODE === '1' && demoUsers.some(user => user.username === username)) {
    const demoHash = await hashPassword(demoPassword, 'accadio-fictional-demo');
    await prepareDemo(db, demoHash);
  }
  const user = await query(db, 'SELECT * FROM staff WHERE username=? AND active=1 AND (demo=0 OR ?=1)',
    username, Number(env.DEMO_MODE === '1')).first();
  const computed = await hashPassword(password, user?.password_hash.split('.')[0] ?? 'missing-account');
  ensure(user && matches(computed, user.password_hash), 'The username or password is incorrect.', 401);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const at = new Date().toISOString();
  const oldToken = requestToken(request);
  await db.batch([
    query(db, 'DELETE FROM sessions WHERE expires_at<=? OR id_hash=?', at, oldToken ? await digest(oldToken) : ''),
    query(db, 'DELETE FROM login_attempts WHERE attempt_key=? OR resets_at<=?', attemptKey, Date.now()),
    query(db, 'INSERT INTO sessions VALUES (?,?,?)', await digest(token), user.id, new Date(Date.now() + duration * 1000).toISOString())
  ]);
  return output({ id: user.id, name: user.name, role: user.role, is_owner: user.is_owner }, 200, {
    'Set-Cookie': cookie(request, token, duration)
  });
}
export async function signOut(request, env) {
  const token = requestToken(request);
  if (token) await query(env.DB, 'DELETE FROM sessions WHERE id_hash=?', await digest(token)).run();
  return output({ ok: true }, 200, { 'Set-Cookie': cookie(request, '', 0) });
}
