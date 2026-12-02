export const roles = { admin: 'Admin', packing: 'Packing', production: 'Production', rider: 'Delivery Riders', controller: 'Web Controller' };
export const rolesIn = (...allowed) => ({ role }) => allowed.includes(role);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function ensure(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}
export function query(db, sql, ...args) {
  const prepared = db.prepare(sql);
  return args.length ? prepared.bind(...args) : prepared;
}
export function output(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}
export function textField(value, limit = 250, required = false) {
  ensure(typeof (value ?? '') === 'string', 'Enter text for this field.');
  const str = (value ?? '').trim();
  ensure(str.length <= limit && (!required || str.length > 0), required ? 'Complete all required fields.' : 'A text field is too long.');
  return str;
}
export function integer(value, min, max, label) {
  ensure(Number.isSafeInteger(value) && value >= min && value <= max, 'Enter a valid ' + label + '.');
  return value;
}
export async function body(request) {
  ensure(request.headers.get('content-type')?.includes('application/json'), 'JSON is required.', 415);
  const raw = await request.text();
  ensure(raw.length <= 45_000, 'This form is too large.', 413);
  try {
    const value = JSON.parse(raw);
    ensure(value && typeof value === 'object' && !Array.isArray(value), 'Invalid form.');
    return value;
  } catch { throw new HttpError(400, 'Invalid form.'); }
}
export function businessDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function addBusinessDays(date, days) {
  return businessDate(new Date(new Date(date + 'T12:00:00+05:30').valueOf() + days * 86_400_000));
}
export function orderTotal(state) {
  return state.lines.reduce((sum, line) => sum + line.quantity * line.price, 0) + state.deliveryCharge - state.discount;
}
export function ledger(payments, total, riderId = null) {
  const receipts = payments.filter(payment => payment.kind === 'receipt' && payment.verified_at);
  const pending = payments.filter(payment => payment.kind === 'receipt' && !payment.verified_at);
  const refunds=payments.filter(p=>p.kind==='refund' && p.verified_at).reduce((n,p)=>n+p.amount,0);
  const verified = receipts.reduce((sum, payment) => sum + payment.amount, 0)-refunds;
  const forRider = payment => payment.rider_id && (!riderId || payment.rider_id === riderId);
  const cashCollected = receipts.filter(payment => forRider(payment) && payment.method === 'cash').reduce((sum, payment) => sum + payment.amount, 0);
  const handedOver = payments.filter(payment => forRider(payment) && payment.kind === 'handover' && payment.verified_at).reduce((sum, payment) => sum + payment.amount, 0);
  const pendingSettlement = payments.filter(payment => forRider(payment) && payment.kind === 'handover' && !payment.verified_at).reduce((sum, payment) => sum + payment.amount, 0);
  return { total, verified, due: total - verified, pending: pending.reduce((sum, payment) => sum + payment.amount, 0),
    cashCollected, handedOver, pendingSettlement, cashHeld: cashCollected - handedOver };
}

export async function limitedBytes(request, limit) {
  ensure(Number(request.headers.get('content-length')) <= limit, 'The upload is too large.', 413);
  const reader = request.body?.getReader();
  ensure(reader, 'Choose a file first.');
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new HttpError(413, 'The upload is too large.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
