import { findOrder } from './orders.js';
import { body, ensure, limitedBytes, output, query, textField } from './shared.js';

const permitted = `r.demo=? AND (r.reporter_id=? OR (? IN ('admin','controller') AND
  NOT EXISTS (
    SELECT 1 FROM json_each(r.required_scopes) scope WHERE NOT EXISTS (
      SELECT 1 FROM staff_scopes mine WHERE mine.staff_id=? AND mine.brand_id=json_extract(scope.value,'$[0]')
        AND mine.branch_id=json_extract(scope.value,'$[1]')
    )
  )))`;
const args = user => [user.demo,user.id,user.role,user.id];
const validId = value => typeof value==='string' && /^[a-f0-9-]{36}$/.test(value);
const screens = new Set(['home','orders','stock','delivery','shift','invoices','cash','reports','alerts',
  'exceptions','tv','settings','dispatch','branch','inspect','bug-reports','sync','operations','view-as','access']);

export async function listBugReports(db,user,mine=false) {
  const {results}=await query(db,`SELECT id,reporter_name,COALESCE(reported_role,workspace) AS workspace,screen,description,order_id,order_number,
    mime IS NOT NULL AS attachment,status,created_at,updated_at FROM bug_reports r WHERE ${permitted}
    AND (?=0 OR r.reporter_id=?) ORDER BY created_at DESC,id DESC LIMIT 250`,...args(user),Number(mine),user.id).all();
  return output(results);
}
export async function createBugReport(request,db,user,validImage) {
  const bytes=await limitedBytes(request,1_048_576+16_384);
  let form;
  try {
    form=await new Response(bytes,{headers:{'Content-Type':request.headers.get('content-type') ?? ''}}).formData();
  } catch { ensure(false,'Send a valid problem report.'); }
  const id=form.get('requestId');
  ensure(validId(id),'Invalid ticket request.');
  const prior=await query(db,'SELECT reporter_id,demo FROM bug_reports WHERE id=?',id).first();
  if (prior) {
    ensure(prior.reporter_id===user.id && prior.demo===user.demo,'Ticket already exists.',409);
    return output({id},200);
  }
  const description=textField(form.get('description'),1200,true);
  const screen=textField(form.get('screen'),32,true);
  ensure(screens.has(screen),'Unknown report screen.');
  const orderId=textField(form.get('orderId'),80);
  const order=orderId ? await findOrder(db,user,orderId) : null;
  ensure(!order || user.role!=='production' || (order.status!=='draft' && order.state.cancellation?.from!=='draft'),'Order not found.',404);
  const file=form.get('screenshot');
  let mime=null,screenshot=null;
  if (file instanceof File && file.size) {
    ensure(file.size<=1_048_576,'Screenshot must be 1 MB or smaller.',413);
    screenshot=new Uint8Array(await file.arrayBuffer());
    ensure(validImage(screenshot,file.type),'Attach a PNG, JPEG or WebP screenshot.',415);
    mime=file.type;
  }
  const scopeRows=(await query(db,'SELECT brand_id,branch_id FROM staff_scopes WHERE staff_id=?',user.id).all()).results;
  const requiredScopes=scopeRows.map(row=>[row.brand_id,row.branch_id]);
  if(order) {
    for(const branch of [order.branch_id,order.booking_branch]) {
      if(!requiredScopes.some(([brand,id])=>brand===order.brand_id&&id===branch)) requiredScopes.push([order.brand_id,branch]);
    }
  }
  const at=new Date().toISOString();
  const saved=await query(db,`INSERT OR IGNORE INTO bug_reports(id,demo,reporter_id,reporter_name,workspace,screen,description,
    order_id,order_number,required_scopes,screenshot,mime,created_at,updated_at,reported_role) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    id,user.demo,user.id,user.name,user.role==='controller'?'admin':user.role,screen,description,order?.id??null,order?.number??null,
    JSON.stringify(requiredScopes),screenshot,mime,at,at,user.role==='controller'?'controller':null).first();
  if (!saved) {
    ensure(await query(db,'SELECT 1 FROM bug_reports WHERE id=? AND reporter_id=? AND demo=?',id,user.id,user.demo).first(),
      'Ticket already exists.',409);
  }
  return output({id},saved?201:200);
}
export async function bugScreenshot(db,user,id) {
  const row=await query(db,`SELECT screenshot,mime FROM bug_reports r WHERE r.id=? AND ${permitted}`,id,...args(user)).first();
  ensure(row?.screenshot,'Screenshot not found.',404);
  return row;
}
export async function updateBugStatus(request,db,user,id) {
  ensure(['admin','controller'].includes(user.role),'Admin access is required.',403);
  const data=await body(request);
  ensure(['New','In Progress','Resolved'].includes(data.status),'Choose a report status.');
  const result=await query(db,`UPDATE bug_reports AS r SET status=?,updated_at=?,updated_by=?
    WHERE r.id=? AND ${permitted} RETURNING id`,data.status,new Date().toISOString(),user.id,id,...args(user)).first();
  ensure(result,'Report not found.',404);
  return output({ok:true});
}
