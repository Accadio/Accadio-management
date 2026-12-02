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
  return query(env.DB, `SELECT staff.demo, staff.id, staff.name, staff.username, CASE WHEN wc.staff_id IS NOT NULL THEN 'controller' ELSE staff.role END AS role, staff.is_owner, staff_tv_modes.lock_id AS tv_lock_id
    FROM sessions JOIN staff ON staff.id=sessions.staff_id
    LEFT JOIN web_controller_access wc ON wc.staff_id=staff.id AND wc.demo=staff.demo
    LEFT JOIN staff_tv_modes ON staff_tv_modes.staff_id=staff.id
    WHERE sessions.id_hash=? AND sessions.expires_at>? AND staff.active=1 AND staff.demo=? AND NOT EXISTS(SELECT 1 FROM staff other WHERE other.demo<>staff.demo)`,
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
async function authenticate(request, env) {
  const db = env.DB;
  const data = await body(request);
  const username = textField(data.username, 80, true).toLowerCase();
  const password = textField(data.password, 160, true);
  const attemptKey = await digest(username + ':' + (request.headers.get('cf-connecting-ip') ?? 'local'));
  await tryLogin(db, attemptKey);
  if (env.DEMO_MODE === '1' && demoUsers.some(user => user.username === username)) {
    ensure(!await query(db,'SELECT 1 FROM staff WHERE demo=0 LIMIT 1').first(),'Development samples require a separate database.',409);
    const demoHash = await hashPassword(demoPassword, 'accadio-fictional-demo');
    await prepareDemo(db, demoHash);
  }
  const user = await query(db, `SELECT staff.*, CASE WHEN wc.staff_id IS NOT NULL THEN 'controller' ELSE staff.role END AS effective_role FROM staff
    LEFT JOIN web_controller_access wc ON wc.staff_id=staff.id AND wc.demo=staff.demo
    WHERE username=? AND active=1 AND staff.demo=? AND NOT EXISTS(SELECT 1 FROM staff other WHERE other.demo<>staff.demo)`,
    username, Number(env.DEMO_MODE === '1')).first();
  const computed = await hashPassword(password, user?.password_hash.split('.')[0] ?? 'missing-account');
  ensure(user && matches(computed, user.password_hash), 'The username or password is incorrect.', 401);
  return { user:{...user,role:user.effective_role}, attemptKey };
}
const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sessionExpiry = () => new Date(Date.now() + duration * 1000).toISOString();
export async function confirmCurrentPassword(request, db, user, password) {
  const key = await digest('confirm:'+user.id);
  await tryLogin(db,key);
  const account = await query(db,'SELECT password_hash FROM staff WHERE id=? AND active=1',user.id).first();
  const candidate = await hashPassword(textField(password,160,true),account?.password_hash.split('.')[0] ?? 'missing-account');
  if (!account || !matches(candidate,account.password_hash)) {
    return null;
  }
  await query(db,'DELETE FROM login_attempts WHERE attempt_key=?',key).run();
  return account.password_hash;
}
export async function revokeOtherSessions(request, db, staffId, passwordHash) {
  return query(db,`DELETE FROM sessions WHERE staff_id=? AND id_hash<>? AND
    EXISTS(SELECT 1 FROM staff WHERE id=? AND password_hash=?)`,
  staffId,await digest(requestToken(request) ?? ''),staffId,passwordHash);
}
export function identity({ id, name, role, is_owner }) {
  return { id, name, role, is_owner };
}
export async function signIn(request, env) {
  const db = env.DB;
  const { user, attemptKey } = await authenticate(request, env);
  const token = newToken();
  const at = new Date().toISOString();
  const oldToken = requestToken(request);
  const [, , session, lock] = await db.batch([
    query(db, 'DELETE FROM sessions WHERE expires_at<=? OR id_hash=?', at, oldToken ? await digest(oldToken) : ''),
    query(db, 'DELETE FROM login_attempts WHERE attempt_key=? OR resets_at<=?', attemptKey, Date.now()),
    query(db, `INSERT INTO sessions SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM staff WHERE id=? AND active=1 AND password_hash=? AND account_version=?)
      RETURNING id_hash`,await digest(token),user.id,sessionExpiry(),user.id,user.password_hash,user.account_version),
    query(db, 'SELECT 1 FROM staff_tv_modes WHERE staff_id=?', user.id)
  ]);
  ensure(session.results.length,'Account changed during sign-in. Try again.',409);
  return output(lock.results.length ? { mode: 'tv' } : identity(user), 200, { 'Set-Cookie': cookie(request, token, duration) });
}
export async function unlockTv(request, env, locked) {
  const { user, attemptKey } = await authenticate(request, env);
  ensure(user.id === locked.id && user.role === 'admin', 'Sign in as the administrator who opened this display.', 403);
  const token = newToken();
  const [lock] = await env.DB.batch([
    query(env.DB,`DELETE FROM staff_tv_modes WHERE staff_id=? AND lock_id=?
      AND EXISTS(SELECT 1 FROM staff WHERE id=? AND active=1 AND password_hash=? AND account_version=?)`,
    user.id,locked.tv_lock_id,user.id,user.password_hash,user.account_version),
    query(env.DB, 'DELETE FROM sessions WHERE staff_id=? AND changes()=1', user.id),
    query(env.DB, 'INSERT INTO sessions SELECT ?,?,? WHERE changes()>0', await digest(token), user.id, sessionExpiry()),
    query(env.DB, 'DELETE FROM login_attempts WHERE attempt_key=?', attemptKey)
  ]);
  ensure(lock.meta.changes === 1, 'This display was already unlocked. Sign in again.', 409);
  return output(identity(user), 200, { 'Set-Cookie': cookie(request, token, duration) });
}
export async function signOut(request, env) {
  const token = requestToken(request);
  if (token) await query(env.DB, 'DELETE FROM sessions WHERE id_hash=?', await digest(token)).run();
  return output({ ok: true }, 200, { 'Set-Cookie': cookie(request, '', 0) });
}
