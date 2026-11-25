import { body, businessDate, ensure, limitedBytes, output, query, textField } from './shared.js';

const duration = 24 * 60 * 60 * 1000;
const draftIdPattern = /^[0-9a-f-]{36}$/i;
const attachmentMax = 4_194_304;
const photoTypes = ['image/jpeg','image/png','image/webp'];
const draftKey = (staffId,draftId) => 'tv-drafts/' + staffId + '/' + draftId;

async function tvInput(request) {
  const type = request.headers.get('content-type') ?? '';
  if (!type.startsWith('multipart/form-data;')) return { data:await body(request), file:null };
  const bytes = await limitedBytes(request, attachmentMax + 65_536);
  let form;
  try { form = await new Response(bytes,{ headers:{ 'Content-Type':type } }).formData(); }
  catch { ensure(false, 'Invalid form attachment.'); }
  const payload = form.get('payload');
  ensure(typeof payload === 'string', 'Invalid form draft.');
  const json = new Request(request.url,{method:'POST',headers:{'content-type':'application/json'},body:payload});
  const file = form.get('attachment');
  ensure(file instanceof File && file.size > 0 && photoTypes.includes(file.type), 'Use a JPEG, PNG or WebP attachment.');
  ensure(file.size <= attachmentMax, 'The attachment exceeds 4 MB.', 413);
  return { data:await body(json), file };
}
function base64(bytes) {
  let value = '';
  for (let offset = 0; offset < bytes.length; offset += 16384) value += String.fromCharCode(...bytes.subarray(offset,offset+16384));
  return btoa(value);
}

export function tvLocked() {
  return output({ code: 'tv_locked', error: 'Unlock Admin to continue.' }, 423);
}
export async function enterTv(request, env, user) {
  ensure(user.role === 'admin', 'Admin access is required.', 403);
  const { data, file } = await tvInput(request);
  const branchId = textField(data.branchId, 80, true);
  const db = env.DB;
  const branch = await query(db, `SELECT 1 FROM staff_scopes
    WHERE staff_id=? AND branch_id=? LIMIT 1`, user.id, branchId).first();
  ensure(branch, 'This branch is outside your scope.', 403);

  const now = new Date();
  const at = now.toISOString();
  const lockId = crypto.randomUUID();
  const statements = [query(db, 'INSERT OR IGNORE INTO staff_tv_modes VALUES (?,?,?,?)', user.id, lockId, branchId, at)];
  let key;
  if (data.draft !== undefined || file) {
    ensure(draftIdPattern.test(data.draftId ?? ''), 'Invalid form draft ID.');
    ensure(data.draft && typeof data.draft === 'object' && !Array.isArray(data.draft), 'Invalid form draft.');
    const attachment = file ? { type:file.type, name:textField(file.name.slice(0,180),180) || 'photo' } : null;
    const draft = JSON.stringify({ fields:data.draft, attachment });
    ensure(new TextEncoder().encode(draft).length <= 36_000, 'The unfinished form is too large to save.');
    statements.push(query(db, `INSERT OR IGNORE INTO staff_tv_drafts
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM staff_tv_modes WHERE staff_id=?)`,
    user.id, data.draftId, draft, new Date(now.valueOf() + duration).toISOString(), user.id));
    if (file) {
      ensure(env.BUCKET, 'Private draft attachment storage is unavailable.', 503);
      key = draftKey(user.id,data.draftId);
      await env.BUCKET.put(key,await file.arrayBuffer());
    }
  }
  try { await db.batch(statements); }
  catch (error) {
    if (key) await env.BUCKET.delete(key).catch(() => {});
    throw error;
  }
  const expired = await query(db, `SELECT draft_id FROM staff_tv_drafts WHERE staff_id=? AND expires_at<=? LIMIT 40`,user.id,at).all();
  if (expired.results.length) {
    try {
      if (env.BUCKET) await env.BUCKET.delete(expired.results.map(row => draftKey(user.id,row.draft_id)));
      await db.batch(expired.results.map(row => query(db,'DELETE FROM staff_tv_drafts WHERE staff_id=? AND draft_id=? AND expires_at<=?',user.id,row.draft_id,at)));
    } catch { /* The next TV entry can retry pruning expired private drafts. */ }
  }
  return output({ mode: 'tv' });
}
export async function restoreTvDraft(request, env, user) {
  ensure(user.role === 'admin', 'Admin access is required.', 403);
  const { draftId } = await body(request);
  ensure(draftIdPattern.test(draftId ?? ''), 'Invalid form draft ID.');
  const at = new Date().toISOString();
  const match = `staff_id=? AND draft_id=? AND expires_at>? AND NOT EXISTS (SELECT 1 FROM staff_tv_modes WHERE staff_id=?)`;
  const args = [user.id,draftId,at,user.id];
  const item = await query(env.DB,'SELECT body FROM staff_tv_drafts WHERE ' + match,...args).first();
  if (!item) return output({ draft:null });
  const { fields, attachment } = JSON.parse(item.body);
  const key = draftKey(user.id,draftId);
  let photo = null;
  if (attachment) {
    ensure(env.BUCKET, 'Private draft attachment storage is unavailable.', 503);
    const file = await env.BUCKET.get(key);
    if (file) photo = { ...attachment, encoded:base64(new Uint8Array(await file.arrayBuffer())) };
  }
  const removed = await query(env.DB,'DELETE FROM staff_tv_drafts WHERE ' + match + ' RETURNING draft_id',...args).first();
  if (!removed) return output({ draft:null });
  if (photo) await env.BUCKET.delete(key).catch(() => {});
  return output(photo ? { draft:fields, photo } : { draft:fields });
}

export async function readTv(env, user) {
  ensure(user.role === 'admin' && user.tv_lock_id, 'Open TV Mode from the Admin workspace.', 403);
  const generatedAt = new Date().toISOString();
  const day = businessDate(new Date(generatedAt));
  const db = env.DB;
  const branch = await query(db, `SELECT b.id,b.name FROM staff_tv_modes t JOIN branches b ON b.id=t.branch_id
    WHERE t.staff_id=? AND t.lock_id=? AND EXISTS (SELECT 1 FROM staff_scopes s WHERE s.staff_id=t.staff_id AND s.branch_id=b.id)`,
  user.id, user.tv_lock_id).first();
  ensure(branch, 'This display branch is unavailable.', 403);
  const scope = `o.branch_id=? AND EXISTS (
    SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=o.brand_id AND s.branch_id=o.branch_id
  ) AND EXISTS (
    SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=o.brand_id AND s.branch_id=o.booking_branch
  ) AND EXISTS (SELECT 1 FROM staff_tv_modes t WHERE t.staff_id=? AND t.lock_id=?)`;
  const scopeArgs = [branch.id, user.id, user.id, user.id, user.tv_lock_id];
  const [totals, next] = await db.batch([
    query(db, `SELECT o.status, count(*) AS total FROM orders o WHERE ${scope}
      AND substr(o.due_at,1,10)=? AND o.status IN ('preparing','ready','out','arrived','completed') GROUP BY o.status`,
    ...scopeArgs, day),
    query(db, `SELECT o.number AS reference,o.due_at AS dueAt,o.status FROM orders o WHERE ${scope}
      AND substr(o.due_at,1,10)<=? AND o.status NOT IN ('draft','completed','delivered','returned')
      ORDER BY o.due_at,o.number LIMIT 3`, ...scopeArgs, day)
  ]);
  const byStatus = Object.fromEntries(totals.results.map(({ status, total }) => [status, total]));
  return output({
    branch: branch.name, day, generatedAt,
    counts: { preparing: byStatus.preparing ?? 0, ready: byStatus.ready ?? 0,
      out: (byStatus.out ?? 0) + (byStatus.arrived ?? 0), completed: byStatus.completed ?? 0 },
    urgent: next.results
  });
}
