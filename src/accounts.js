import { confirmCurrentPassword, digest, hashPassword, revokeOtherSessions } from './auth.js';
import { body, ensure, HttpError, output, query } from './shared.js';

const roles = ['admin','production','packing','rider'];
const activeWork = `EXISTS (SELECT 1 FROM rider_shifts WHERE rider_id=staff.id AND ended_at IS NULL)
  OR EXISTS (SELECT 1 FROM active_orders WHERE rider_id=staff.id AND status NOT IN ('completed','delivered','returned'))`;

function fieldError(field, message, status=400) {
  throw Object.assign(new HttpError(status,message),{field});
}
function fieldText(data, field, max, required=false) {
  const value = typeof data[field]==='string' ? data[field].trim() : '';
  if ((required && !value) || value.length>max) fieldError(field,'Enter '+(required?'1 to ':'up to ')+max+' characters.');
  return value;
}
function profile(data) {
  const email = fieldText(data,'email',254);
  const contact = fieldText(data,'contact',60);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fieldError('email','Enter a valid email address.');
  return {name:fieldText(data,'name',100,true),email,contact};
}
function newPassword(data) {
  const value = data.newPassword;
  if (typeof value!=='string' || value.length<12 || value.length>160 || value!==value.trim())
    fieldError('newPassword','Use 12 to 160 characters without leading or trailing spaces.');
  if (value!==data.confirmPassword) fieldError('confirmPassword','The passwords do not match.');
  return value;
}
async function reauthenticate(request,db,user,data) {
  if (!data.currentPassword) fieldError('currentPassword','Enter your current password.');
  const hash = await confirmCurrentPassword(request,db,user,data.currentPassword);
  if (!hash) fieldError('currentPassword','The current password is incorrect.');
  return hash;
}

export async function accountProfile(request,db,user) {
  ensure(user.role==='admin','Owner access is required.',403);
  if (request.method==='GET') {
    return output(await query(db,'SELECT id,name,email,contact FROM staff WHERE id=?',user.id).first());
  }
  const {name,email,contact} = profile(await body(request));
  const result = await query(db,`UPDATE staff SET name=?,email=?,contact=?,account_version=?
    WHERE id=? AND active=1 AND role='admin' RETURNING id,name,email,contact`,name,email,contact,crypto.randomUUID(),user.id).first();
  ensure(result,'Owner access changed. Sign in again.',403);
  return output(result);
}

export async function changePassword(request,db,user) {
  const data = await body(request);
  const password = newPassword(data);
  const oldHash = await reauthenticate(request,db,user,data);
  if (password===data.currentPassword) fieldError('newPassword','Choose a different password.');
  const hash = await hashPassword(password);
  const [change] = await db.batch([
    query(db,'UPDATE staff SET password_hash=?,account_version=? WHERE id=? AND active=1 AND password_hash=? RETURNING id',
      hash,crypto.randomUUID(),user.id,oldHash),
    await revokeOtherSessions(request,db,user.id,hash),
    query(db,'DELETE FROM staff_password_links WHERE staff_id=? AND EXISTS(SELECT 1 FROM staff WHERE id=? AND password_hash=?)',user.id,user.id,hash)
  ]);
  ensure(change.results.length,'Password changed in another session. Sign in again.',409);
  return output({ok:true});
}

const managedScopes = `NOT EXISTS (SELECT 1 FROM staff_scopes target WHERE target.staff_id=s.id AND NOT EXISTS
  (SELECT 1 FROM staff_scopes mine WHERE mine.staff_id=? AND mine.brand_id=target.brand_id AND mine.branch_id=target.branch_id))`;
export async function staffDirectory(db,user) {
  ensure(['admin','controller'].includes(user.role),'Admin access is required.',403);
  const {results} = await query(db,`SELECT s.id,s.username,s.name,s.email,s.contact,s.role,s.active,s.account_version,
    (SELECT json_group_array(json_array(brand_id,branch_id)) FROM staff_scopes WHERE staff_id=s.id) AS scopes
    FROM staff s WHERE s.demo=? AND s.id<>? AND NOT EXISTS(SELECT 1 FROM web_controller_access wc WHERE wc.staff_id=s.id) AND ${managedScopes}
    ORDER BY s.active DESC,s.name`,user.demo,user.id,user.id).all();
  return results.map(row=>({...row,scopes:JSON.parse(row.scopes)}));
}

const requestScopes = `SELECT json_extract(value,'$[0]') AS brand_id,json_extract(value,'$[1]') AS branch_id FROM json_each(?)`;
const scopeAllowed = `NOT EXISTS (SELECT 1 FROM (${requestScopes}) requested WHERE NOT EXISTS (
  SELECT 1 FROM staff_scopes mine WHERE mine.staff_id=? AND mine.brand_id=requested.brand_id AND mine.branch_id=requested.branch_id))`;
const adminStillAuthorized = `EXISTS(SELECT 1 FROM staff a WHERE id=? AND active=1 AND password_hash=?
  AND (role='admin' OR EXISTS(SELECT 1 FROM web_controller_access wc WHERE wc.staff_id=a.id AND wc.demo=a.demo)))`;
function selectedScopes(value) {
  if (!Array.isArray(value) || !value.length || value.length>200 ||
    value.some(pair=>!Array.isArray(pair) || pair.length!==2 || pair.some(id=>typeof id!=='string'||!id||id.length>80)))
    fieldError('scopes','Select at least one authorised brand and branch.');
  const encoded = [...new Set(value.map(pair=>JSON.stringify(pair)))].sort();
  return '['+encoded.join(',')+']';
}
async function passwordLink() {
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  return {token,hash:await digest(token),expires:new Date(Date.now()+3600000).toISOString()};
}
function storeLink(db,id,link,version) {
  return query(db,`INSERT INTO staff_password_links SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM staff WHERE id=? AND account_version=? AND active=1)
    ON CONFLICT(staff_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at`,id,link.hash,link.expires,id,version);
}
export async function controllerInvitationAvailable(db,user,configuredUsername){
  return user.role==='admin' && user.demo===0 &&
    /^[a-z0-9][a-z0-9._-]{2,79}$/.test(configuredUsername || '') &&
    !await query(db,'SELECT 1 FROM web_controller_access WHERE demo=0').first();
}
export async function changeStaff(request,db,user,configuredControllerUsername) {
  ensure(['admin','controller'].includes(user.role),'Admin access is required.',403);
  const data = await body(request);
  const invite = data.action==='invite';
  const reset = data.action==='reset';
  ensure(invite || reset || data.action==='edit','Choose a staff action.');
  const target = invite ? null : (await staffDirectory(db,user)).find(row=>row.id===data.id);
  ensure(invite || target,'This staff account is outside your management scope.',403);
  ensure(invite || target.account_version===data.version,'Staff record changed. Reopen it and try again.',409);
  if (reset) ensure(target.active,'Activate the account before creating a password reset link.',409);
  const changed = reset ? target : profile(data);
  const controllerInvite=data.role==='controller';
  if(controllerInvite){
    ensure(invite && await controllerInvitationAvailable(db,user,configuredControllerUsername),
      'A Web Controller invitation requires a configured, unassigned username in the live environment.',403);
    ensure(changed.name==='Web Controller','Use Web Controller as the display name.');
  }
  const role = reset ? target.role : controllerInvite ? 'packing' : data.role;
  if (!roles.includes(role)) fieldError('role','Choose an authorised role.',403);
  const scopes = selectedScopes(reset ? target.scopes : data.scopes);
  if (!(await query(db,'SELECT '+scopeAllowed+' AS allowed',scopes,user.id).first()).allowed)
    fieldError('scopes','One or more branches are outside your scope.',403);
  const username = invite ? fieldText(data,'username',80,true).toLowerCase() : target.username;
  if(invite && user.demo===0 && !controllerInvite && username===configuredControllerUsername)
    fieldError('role','This username is reserved for Web Controller.',403);
  if(controllerInvite && username!==configuredControllerUsername)
    fieldError('username','Use the designated Web Controller username.',403);
  if (invite && !/^[a-z0-9][a-z0-9._-]{2,79}$/.test(username)) fieldError('username','Use 3 to 80 letters, digits, periods, underscores or hyphens.');
  const managerHash = await reauthenticate(request,db,user,data);
  const manager = [user.id,managerHash];
  const id = target?.id ?? crypto.randomUUID();
  const version = crypto.randomUUID();
  const active = reset || invite ? 1 : Number(data.active===true);
  const accessChanged = !invite && (active!==target.active || role!==target.role || !target.scopes.length || scopes!==selectedScopes(target.scopes));
  const link = invite || reset ? await passwordLink() : null;
  const statements = [invite ?
    query(db,`INSERT INTO staff (id,username,name,role,password_hash,demo,email,contact,account_version)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${adminStillAuthorized} AND ${scopeAllowed}
      AND (?=0 OR NOT EXISTS(SELECT 1 FROM web_controller_access WHERE demo=0))
      ON CONFLICT(username) DO NOTHING RETURNING id`,
    id,username,changed.name,role,await hashPassword(crypto.randomUUID()),user.demo,changed.email,changed.contact,version,...manager,scopes,user.id,Number(controllerInvite)) :
    query(db,`UPDATE staff AS s SET name=?,email=?,contact=?,role=?,is_owner=CASE WHEN ?='admin' THEN is_owner ELSE 0 END,active=?,account_version=?
      WHERE id=? AND account_version=? AND demo=? AND NOT EXISTS(SELECT 1 FROM web_controller_access wc WHERE wc.staff_id=s.id)
      AND ${managedScopes} AND ${adminStillAuthorized} AND ${scopeAllowed}
      AND (?=0 OR NOT (${activeWork.replaceAll('staff.id','s.id')})) RETURNING id`,
    changed.name,changed.email,changed.contact,role,role,active,version,id,target.account_version,user.demo,user.id,...manager,scopes,user.id,Number(accessChanged))];
  const saved = 'EXISTS(SELECT 1 FROM staff WHERE id=? AND account_version=?)';
  if (invite || accessChanged) {
    statements.push(query(db,`DELETE FROM staff_scopes WHERE staff_id=? AND ${saved}`,id,id,version),
      query(db,`INSERT INTO staff_scopes SELECT ?,brand_id,branch_id FROM (${requestScopes}) WHERE ${saved}`,id,scopes,id,version),
      query(db,`DELETE FROM sessions WHERE staff_id=? AND ${saved}`,id,id,version),
      query(db,`DELETE FROM staff_tv_modes WHERE staff_id=? AND ${saved}`,id,id,version),
      query(db,`DELETE FROM staff_password_links WHERE staff_id=? AND ${saved}`,id,id,version));
  }
  if(controllerInvite)statements.push(query(db,`INSERT INTO web_controller_access SELECT ?,? WHERE ${saved}`,
    user.demo,id,id,version));
  if (link) statements.push(storeLink(db,id,link,version));
  statements.push(query(db,`INSERT INTO control_audit SELECT ?,?,?,?,?,? WHERE ${saved}`,
    crypto.randomUUID(),user.demo,user.id,controllerInvite?'Web Controller invited':data.action==='reset'?'Password reset issued':'Staff '+data.action,id,new Date().toISOString(),id,version));
  const [result] = await db.batch(statements);
  if (!result.results.length && invite && await query(db,'SELECT 1 FROM staff WHERE username=?',username).first())
    fieldError('username','That username is already in use.',409);
  ensure(result.results.length,'Staff access changed, or the rider still has an open shift or delivery. Reopen the account and check.',409);
  return output(link ? {resetToken:link.token,expires:link.expires} : {ok:true},invite?201:200);
}

export async function redeemPasswordLink(request,env) {
  const data=await body(request);
  ensure(typeof data.token==='string' && /^[a-f0-9]{64}$/.test(data.token),'This password link is invalid or expired.',400);
  const password=newPassword(data);
  const now=new Date().toISOString();
  const tokenHash=await digest(data.token);
  const demo=Number(env.DEMO_MODE==='1');
  const account=await query(env.DB,`SELECT s.id FROM staff_password_links p JOIN staff s ON s.id=p.staff_id
    WHERE p.token_hash=? AND p.expires_at>? AND s.active=1 AND s.demo=?
      AND NOT EXISTS(SELECT 1 FROM staff WHERE demo<>?)`,tokenHash,now,demo,demo).first();
  ensure(account,'This password link is invalid or expired.',400);
  const hash=await hashPassword(password);
  const [result]=await env.DB.batch([
    query(env.DB,`UPDATE staff SET password_hash=?,account_version=? WHERE id=? AND active=1 AND demo=?
      AND NOT EXISTS(SELECT 1 FROM staff WHERE demo<>?)
      AND EXISTS(SELECT 1 FROM staff_password_links WHERE staff_id=? AND token_hash=? AND expires_at>?) RETURNING id`,
    hash,crypto.randomUUID(),account.id,demo,demo,account.id,tokenHash,new Date().toISOString()),
    query(env.DB,'DELETE FROM sessions WHERE staff_id=? AND EXISTS(SELECT 1 FROM staff WHERE id=? AND password_hash=?)',account.id,account.id,hash),
    query(env.DB,'DELETE FROM staff_password_links WHERE staff_id=? AND token_hash=? AND EXISTS(SELECT 1 FROM staff WHERE id=? AND password_hash=?)',
      account.id,tokenHash,account.id,hash)
  ]);
  ensure(result.results.length,'This password link is invalid or expired.',400);
  return output({ok:true});
}
