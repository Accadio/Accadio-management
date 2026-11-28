import { containsSecret } from './ezzu-gemini.js';

// Route keys match the workspace navigation in public/app.js. Field identifiers match the rendered controls.
const pages = {
  home: {
    admin:['Overview','Start with the priority orders and Today’s Exceptions. Use the brand and branch filters to narrow the view.'],
    packing:['Packing Home','Start a cake booking with New order, or open a prepared order from Ready to Pack.'],
    production:['Production Home','Start with the due-time sheet. Accept submitted orders, assign a maker and record preparation per cake line.'],
    rider:['Rider Home','Start your shift in My Shift, then open an assigned order in My Deliveries.']
  },
  orders:{
    admin:['Orders','Search by order reference, customer name or phone, invoice number or rider. Open Order History to review handoffs.'],
    packing:['Order Queue','Open a booking to review its status. Save unfinished draft keeps it out of Production. Submit to Production sends it to the fulfilment branch.'],
    production:['Production Sheet','Search by order or cake. Filter by due date, status, weight or due time. Accept for Production appears after submission. After an edit, check whether Acknowledge revision is required.']
  },
  stock:{
    admin:['Ready Stock','Check remaining quantity and expiry. Reserve for Order appears on batches with eligible matching lines.'],
    production:['Ready Stock','Use + Add Ready Stock to record a quality-checked batch. Enter its actual batch reference, quantity and expiry.'],
    packing:['Ready Stock','Use Reserve for Order on a matching batch, choose an order line and quantity, then select Confirm reservation. Check the expiry and available quantity.']
  },
  delivery:{
    admin:['Delivery','Open delivery orders to review verification, dispatch, pickup and delivery. An assigned rider must still use Accept pickup.'],
    rider:['My Deliveries','Only deliveries assigned to you appear here. Start a shift at the order’s branch before Accept pickup. Report failed delivery if the handoff fails.']
  },
  dispatch:{packing:['Dispatch','Verify packing with a different authorised account. Use Assign rider, confirm customer and vehicle details, then Confirm dispatch to rider.']},
  branch:{
    packing:['Branch Orders','Use + New Branch Order. The sending branch prepares and dispatches the cakes. Record receipt and any shortages against the same order.'],
    production:['Branch Orders','Prepare lines assigned to the sending branch. Packing handles dispatch and receipt.']
  },
  shift:{
    admin:['Rider shifts','Review shift history and manage company phones and vehicles. Active assignments can prevent retiring an asset.'],
    rider:['My Shift','Use Start shift with an available company phone and vehicle at the branch. Swap assets records a reason. Review open deliveries and cash before End shift.']
  },
  invoices:{
    admin:['Invoice report','Filter issued invoices, then use View Invoice or Download PDF. Use the invoice’s recorded total and verified payments when checking the balance.'],
    packing:['Invoice report','Open the issued customer invoice with View Invoice. Use Packing Slip for internal handoff.']
  },
  cash:{
    admin:['Receivables & Cash','Review verified receipts, pending verification and rider handovers. Direct company UPI is separate from cash held by a rider.'],
    rider:['Cash Settlements','Review cash awaiting handover. Open the order and use Report cash handover when cash was handed over.']
  },
  reports:{
    admin:['Reports & Analytics','Use the date, brand and branch filters. Figures compare periods by order due date. For daily closing, review the day here and reconcile payments and handovers in Receivables & Cash.'],
    packing:['Packing Reports','Use the date, brand and branch filters to review packing checks, dispatch and pending handovers.'],
    production:['Production Reports','Use the date, brand and branch filters to review acceptance, prepared lines, pending work and wastage.'],
    rider:['Reports & Analytics','Review your own deliveries, returns and cash. Use the date, brand and branch filters to narrow the report.']
  },
  alerts:{all:['Alerts','Review reminders for your workspace and open the source order. A cleared alert does not cancel the order.']},
  exceptions:{all:['Today’s Exceptions','Open an exception to review the responsible team and the next action. Earlier orders can stay here until resolved.']},
  tv:{admin:['TV Mode','Choose the display scope in TV Mode settings. Return to the signed-in workspace before viewing private order details.']},
  settings:{admin:['Business Settings','Manage business profile, branch hours, defaults, printing, staff access and Ezzu Sources & Feedback. Changes take effect after Save.']},
  inspect:{admin:['Switch Workspace','Choose a role, branch and staff member, then select View queue. This inspection is read-only.']}
};

const bookingRoles=['admin','packing'];
const stockRoles=['admin','packing','production'];
const forms = {
  'new-form': [bookingRoles,'New order', {
    customer:['Customer name','Required. Used on the booking and customer invoice.'],
    contact:['Contact number','Optional booking contact. Add it when staff need to confirm delivery details.'],
    type:['Order type','Required. Delivery needs an address, Pickup stays at the counter, and Branch Order transfers cakes between branches.'],
    dueDate:['Due date','Required. The date the cakes are due.'],
    dueTime:['Due time (IST)','Required. Enter the handover deadline in India Standard Time.'],
    address:['Delivery address','Required for Delivery. The field is disabled and hidden for Pickup and Branch Order.'],
    recipient:['Recipient','Optional when booking. If left empty, ACCADIO uses the customer name.'],
    landmark:['Landmark','Optional directions for the rider.'],
    deliveryCharge:['Delivery charge (₹)','Optional. Adds to the customer total.'],
    flavour:['Flavour','Required for each cake line.'],
    weight:['Weight','Required for each cake line, for example 1 kg. Ready Stock must match it.'],
    quantity:['Quantity','Required. Enter 1 to 500 cakes on this line.'],
    price:['Unit price (₹)','Required. Enter the price for one cake in rupees, before discounts and delivery charges.'],
    inscription:['Inscription','Optional. Enter the exact icing message to put on the cake.'],
    shape:['Type / shape','Optional shape or cake type.'],
    design:['Design notes','Optional instructions for decorating this cake.'],
    accessories:['Accessories','Optional extras for this line.'],
    packaging:['Packaging','Optional packing instructions.'],
    brand:['Brand','Choose an authorised brand. The choice controls which branches are offered.'],
    bookingBranch:['Booking branch','The branch handling the booking. On a Branch Order this is Receiving branch.'],
    branch:['Fulfilment branch','The branch making the cakes. On a Branch Order this is Sending branch.'],
    discount:['Discount (₹)','Optional. Deducted from the total. The discount cannot make the total negative.'],
    instructions:['Order instructions','Optional instructions for this booking.'],
    photo:['Design photo','Optional private JPEG, PNG or WebP reference for staff working on the order.'],
    designOrder:['Design order · Two-day reminder','Optional. Marks an order that needs a design reminder.'],
    bulkOrder:['Bulk order · Two-day reminder','Optional. Marks a bulk order for a reminder.'],
    advance:['Advance (₹)','Optional. Record only money received. The verified balance changes after the payment is verified.'],
    advanceMethod:['Advance method','Choose how the advance was received.'],
    advanceReference:['Non-cash reference','Required for a non-cash advance. Use the transaction reference so verification can match the payment.'],
    confirmDuplicate:['I reviewed the possible duplicate','Shown only when ACCADIO flags a possible duplicate. Check the existing order before confirming.']
  }],
  'stock-lot-form': [['admin','production'],'+ Add Ready Stock',{
    brandId:['Brand','Select the brand producing this batch.'],branchId:['Branch','Select the branch holding the stock.'],
    batch:['Batch reference','Required. Record the actual batch identifier.'],flavour:['Flavour','Required. Reservations match flavour.'],
    weight:['Weight','Required. Reservations match weight.'],quantity:['Quantity released','Required. Enter 1 to 500 cakes.'],
    expiry:['Expiry date (IST)','Required. The last usable date. The batch must still be valid on the order’s due date.'],
    qc:['Quality check','Required before releasing the batch.']
  }],
  'reserve-row': [bookingRoles,'Reserve for Order',{
    choice:['Order line','Required. Choose an eligible order line that matches this batch.'],
    quantity:['Quantity','Required. Stay within the displayed range. The app previews the available stock after reservation.']
  }],
  'stock-allocation-form':[bookingRoles,'Ready stock',{
    lotId:['Available batch','Choose an eligible batch that matches the order line.'],
    confirmed:['Confirm flavour, weight and quantity for this order line','Required before reserving.'],
    reason:['Reason for release','Required when releasing an unused reservation.']
  }],
  'shift-form': [['admin','rider'],'My Shift',{
    branchId:['Branch','Required. The branch where the phone and vehicle are held.'],
    phoneId:['Company phone','Required when starting or swapping a shift. Select an available phone for the branch.'],
    vehicleId:['Vehicle','Required when starting or swapping a shift. Select a vehicle available at the branch.'],
    reason:['Reason for swap / Handover for open deliveries','A swap requires a reason. Before ending a shift, review outstanding deliveries and cash.'],
    kind:['Asset type','Choose Company phone or Vehicle.'],label:['Asset label / registration','Required when adding or renaming an asset.']
  }],
  'fund-form': [['admin'],'Record customer advance',{
    scope:['Brand and booking branch','Choose where the advance was received.'],customer:['Customer invoice name','Required. Use the name on the future invoice.'],
    amount:['Amount (₹)','Required. Enter the cash or transfer actually received.']
  }],
  'business-settings': [['admin'],'Business Settings',{
    leadMinutes:['Default order lead time in minutes','Prefills a due time for new bookings. The individual booking can still set its own deadline.'],
    expiryDays:['Default stock expiry in days','Prefills a date for new Ready Stock entries. Use the batch’s actual expiry.'],
    reportDays:['Default analytics period','Choose the default date window in Reports & Analytics.'],
    name:['Business name','Required. Used in the workspace and on new invoices.'],
    address:['Business address','Optional business address shown on new invoices.'],
    contact:['Business contact','Optional contact shown on new invoices.'],
    openingHours:['Opening hours','Optional business-wide schedule. Manage specific branches under Existing brands and branches.'],
    paymentDetails:['Payment details for new invoices','Optional customer-facing instructions. Changes apply to new invoices.'],
    width:['Printer width','Choose A4 or Thermal · 76 mm for the default print layout.']
  }],
  'directory-form': [['admin'],'Existing brands and branches',{
    openingHours:['Branch opening hours','Optional. Describe the opening and closing schedule. Use Save to apply changes.']
  }],
  'staff-access-form': [['admin'],'Staff & Access',{
    scope:['Brand and branch scope','Select only the brand and branches this staff member should access.'],
    role:['Role','Choose the user’s workspace. Owner permission is required to grant Admin.'],
    name:['Name','Required. Use the name staff recognise.'],username:['Username','Required. Use a unique username.'],
    active:['Account active','Inactive accounts cannot sign in.']
  }],
  'owner-profile-form': [['admin'],'Owner Account',{
    name:['Name','Required. The signed-in owner name shown in ACCADIO.'],contact:['Contact number or details','Optional owner contact.'],
    email:['Email','Optional email. Use a valid address.']
  }],
  'inspect-form': [['admin'],'Switch Workspace',{
    role:['Workspace','Choose the operational workspace you need to inspect.'],
    branch:['Branch','Filter the view to an authorised branch.'],
    staff:['Staff member','Optionally show a specific staff member’s queue. Inspection is read-only.']
  }],
  'tv-settings': [['admin'],'TV Mode',{
    minutes:['Idle minutes','Required. Enter 1 to 120 minutes for the idle timer.']
  }],
  'filter-form': [null,'Filters',{
    day:['Due date / From date','Filter by the order due date or start of the report window. Leave empty to apply no start-date filter.'],
    until:['To date / Until','The inclusive end of the report filter.'],state:['Status','Choose a workflow state or Any status.'],q:['Search','Find matching orders you can access.'],
    flavour:['Flavour','Filter production cake lines by flavour.'],weight:['Weight','Filter production cake lines by weight.'],
    time:['Due by','Find orders due at or before this time in IST.']
  }],
  'business-logo-form': [['admin'],'Business Logo',{logo:['PNG logo up to 256 KB','Required when saving a replacement logo. Select a PNG no larger than 256 KB.']}],
  'upload-form': [bookingRoles,'Attach design photo',{photo:['JPEG, PNG or WebP up to 4 MB','Required when attaching a design image.']}],
  'problem-form': [null,'Report a Problem',{
    description:['What went wrong?','Required. Describe the issue and what you expected to happen.'],
    orderId:['Link an order (optional)','Optional. Choose an order available to you.'],
    screenshot:['Screenshot (optional, up to 1 MB)','Optional PNG, JPEG or WebP up to 1 MB.']
  }],
  'password-change-form': [null,'Change Password',{
    currentPassword:['Current password','Required for verification. Enter it only in the secure Change Password form.'],
    newPassword:['New password','Required. Enter a new password of at least 12 characters in the secure form.'],
    confirmPassword:['Confirm new password','Required. It must match the new password.']
  }]
};
const actionFields = {
  batch:['Batch reference','Optional preparation detail. Enter the actual batch reference if available.'],
  ingredients:['Ingredient lots / actual use','Optional preparation detail. Record the lots or quantities actually used.'],
  qc:['Cake and batch passed the quality check','Required before you can record preparation.'],
  orderNumber:['Order number','Required for cancellation confirmation. Type the reference shown in the form.'],
  photo:['Proof photo (optional)','Optional private evidence of the actual handover.'],
  inscription:['Cake message','Optional. Enter the text exactly as it should appear on the finished cake.'],
  weight:['Weight','Required in a cake revision. Release matching reservations first if the weight changes.'],
  design:['Design','Optional description of the revised look.'],
  method:['Payment method','Choose how the amount was received. Non-cash receipts require a reference.'],
  checked:['Checklist confirmation','Required. Confirm the checks only after completing them. Packing verification requires a second authorised account.'],
  staffId:['Production employee / Delivery rider','Required. The list shows eligible staff for this order’s brand and branch. A rider must still acknowledge pickup.'],
  reason:['Reason','A reason is required for amendments, failed delivery and other exceptions. Enter what happened.'],
  vehicle:['Vehicle / day log','Required when confirming dispatch. Record the vehicle or day-log reference.'],
  confirmed:['Confirmation','Required. Review the dispatch or actual handover details before confirming.'],
  checks:['Vehicle checks','Required before dispatch. Check the delivery box, fuel and vehicle condition.'],
  reference:['Payment reference','Required for non-cash payments. A handover reference is optional.'],
  amount:['Amount (₹)','Required. Enter the amount actually collected, refunded or handed over.'],
  receiver:['Actual receiver','Required. Enter who actually received the cake.'],
  failureType:['Failure category','Choose why the attempted delivery failed and describe it in Reason.'],
  short:['Short quantity','Enter any dispatched cakes that did not arrive. Explain the shortage in Shortage reason.']
};

const actionsByRole={
  admin:['assign','reassign','verify','pack','line_ready','correct_preparation','revise','edit_booking','branch_send','branch_receive','allocate','refund','receipt','counter','return','hold','accept','assign_maker','cancel_booking','edit_payment','reset_packing'],
  packing:['assign','reassign','verify','pack','revise','edit_booking','branch_send','branch_receive','receipt','counter','return','hold','cancel_booking','reset_packing'],
  production:['assign_maker','line_ready','correct_preparation','accept','ack_revision','wastage','release_hold'],
  rider:['deliver','fail','receipt','handover','edit_payment','return_pending']
};

export function pageGuide(screen, role) {
  const entry=Object.hasOwn(pages,screen)?pages[screen]:null;
  const guidance=entry?.[role] || entry?.all;
  return guidance ? {text:guidance[1],links:[{label:guidance[0],action:'nav:'+screen}]} : null;
}

export function fieldGuide(question, data, role) {
  const selected=data.field;
  const fieldQuestion=/\b(?:field|optional|required|disabled|greyed|grayed|mean|validation)\b|എന്താണ്|എന്തിനാണ്/.test(question);
  if(!fieldQuestion) return null;
  const form=selected && Object.hasOwn(forms,selected.form)?forms[selected.form]:null;
  if(form?.[0] && !form[0].includes(role)) return null;
  const orderAction=selected?.form==='action-form' && actionsByRole[role]?.includes(selected.action);
  const fields=orderAction?actionFields:form?.[2];
  const q=' '+normalizeSearch(question)+' ';
  const named=([label])=>q.includes(' '+normalizeSearch(label)+' ');
  const allowedForms=Object.values(forms).filter(([roles])=>!roles || roles.includes(role));
  const namedMatches=allowedForms.flatMap(([, ,definitions])=>Object.values(definitions).filter(named));
  const unique=new Map(namedMatches.map(entry=>[entry.join('\n'),entry]));
  const found=(fields && Object.values(fields).find(named)) ||
    (fields && Object.hasOwn(fields,selected.name) ? fields[selected.name]:null) ||
    (unique.size===1 ? unique.values().next().value:null) ||
    (['home','orders','branch','dispatch'].includes(data.screen) && bookingRoles.includes(role) ?
      Object.values(forms['new-form'][2]).find(([label])=>question.includes(label.toLowerCase())):null);
  if(found) return {text:found[0]+'\n'+found[1],links:[]};
  if(form || orderAction) {
    const label=typeof selected.label==='string' && selected.label.length<=100 && !containsSecret(selected.label)?selected.label:'';
    const errors={
      valueMissing:'This required field is empty.', typeMismatch:'The value does not match the expected format.',
      rangeUnderflow:'The value is below the allowed minimum.',rangeOverflow:'The value is above the allowed maximum.',
      tooLong:'The value is too long.',patternMismatch:'The value does not match the expected format.',
      stepMismatch:'Use a value that matches the field’s allowed increment.'
    };
    const info=selected.disabled?'The field is disabled in the current form. I can’t verify the specific reason.':
      (selected.required?'The form marks this field as required.':'The form does not require this field by default. A workflow can add requirements.');
    const warning=Object.hasOwn(errors,selected.validation)?errors[selected.validation]:'';
    return {text:[label || form?.[1] || 'Order action',info,warning].filter(Boolean).join('\n'),
      links:[{label:'Report a Problem',action:'ask-report'}]};
  }
  return null;
}

const workflowHelp=[
  [/failed delivery|wrong address|customer refused|no answer/,['rider'],'delivery',
    'Open the assigned order and use Report failed delivery. Choose Failure category and enter Reason. If you already took custody, use Request return and let Packing inspect the return.'],
  [/failed delivery|inspect return|received the goods/,bookingRoles,'orders',
    'Open the failed delivery and check whether the rider took custody. Use Receive and inspect return after the returned cake is checked. Reassign only when the order is eligible.'],
  [/why.*(?:verif|packing)|verify packing|packing checks/,bookingRoles,'orders',
    'Open the order and use Record packing checks. Verify packing requires another authorised account. If the order is held or revised, resolve the correction before dispatch.'],
  [/why.*(?:shift|pickup)|start shift|phone.*vehicle/,['rider'],'shift',
    'Open My Shift. Choose the delivery’s branch and an available Company phone and Vehicle, then select Start shift. Accept pickup requires an active shift at the order’s branch.'],
  [/payment reference|reference.*upi|non.cash.*reference/,['admin','packing','rider'],'cash',
    'Enter the transaction reference for UPI or another non-cash payment. Cash does not require a transaction reference. A new payment stays pending until an authorised verifier checks it.'],
  [/branch.*shortage|partial receipt|receive cakes/,bookingRoles,'branch',
    'Open the branch transfer. Use Receive cakes for the quantity that actually arrived. Record any missing cakes in Short quantity with a Shortage reason.'],
  [/packing slip|internal slip/,bookingRoles,'invoices',
    'Open a verified order and use the Packing Slip in Documents for internal handoff. View Invoice is the customer document.'],
  [/stock.*expir|earlier batch|why.*reserv/,stockRoles,'stock',
    'Ready Stock must match the cake flavour, weight and branch and remain valid through the order’s due date. Choose the first suitable expiring batch. Used or expired quantities cannot be reserved.'],
  [/wastage|waste record/,['production'],'orders',
    'Open a cake line in Production Sheet and use Record wastage when available. Enter the actual quantity and Reason.'],
  [/why.*(?:unavailable|disabled|empty)|no eligible rider/,bookingRoles,'orders',
    'I can’t verify why a specific control is unavailable from this view. Open the order to check its status and next action. Rider assignment needs verified packing and an eligible rider in scope.']
];

export function workflowGuide(question,role) {
  const result=workflowHelp.find(([pattern,roles])=>roles.includes(role) && pattern.test(question));
  if(!result) return null;
  const [,,screen,text]=result;
  return {text,links:pageGuide(screen,role)?.links || pageGuide('home',role)?.links || []};
}

// The handbook contains procedures, never saved order, staff or payment data.
// The same entries power guide browsing, named-screen questions and contextual follow-ups.
const handbook = {
  home: {
    terms:['dashboard','overview','home page','start my work','priority orders','work today'],
    tips:['Use the active brand and branch filters before comparing counts. Open the source order to check its latest saved status.','If a queue is empty, clear filters and confirm you are in the correct workspace.']
  },
  orders: {
    terms:['order queue','production sheet','order history','unfinished booking','submitted order','new order','booking branch','fulfilment branch','find an order','search by invoice','search by phone'],
    roles:{
      admin:['Open Orders → search by reference, invoice, customer phone or rider → Apply. Use Order History to review confirmed changes.'],
      packing:['Use New order, choose the order type and due time, and add at least one cake line. Save unfinished draft stays in Packing. Submit to Production sends the order to the fulfilment branch.'],
      production:['Open Production Sheet and filter by due date or status. Accept for Production applies to a submitted order. Assign a maker before recording a line.']
    },
    tips:['Draft and Awaiting Production are different stages. A draft must be submitted before Production can accept it.']
  },
  production: {
    screen:'orders', title:'Cake preparation',
    terms:['accept for production','preparation checklist','record preparation','preparation engane','തയ്യാറാക്കൽ','record wastage','quality check','quality release','ready to pack','preparation correction','acknowledge revision','maker assignment','mark cake ready','edit cake details'],
    roles:{
      production:['Accept for Production → Assign maker → Record preparation for each cake line. The quality checkbox is required. Batch reference and Ingredient lots / actual use are optional.', 'All cake lines must be ready before the order reaches Packing. Use Acknowledge revision when a booking change needs review.'],
      admin:['Open Orders and check the cake lines and Order History for the Production handoff. Accept for Production and maker assignment are available from eligible orders.'],
      packing:['A submitted booking is available to Production. Once all cake lines are ready, the order becomes available to Packing. Check Acknowledge Packing handoff on the current revision.']
    }
  },
  stock: {
    terms:['ready stock','cake lot','available batch','reserve a cake','stock reservation','stock engane reserve','സ്റ്റോക്ക്','release reservation','add ready stock','stock expiry','reserve batch','wrong stock weight','matching batch'],
    roles:{
      production:['Ready Stock → + Add Ready Stock → enter the actual batch reference, flavour, weight, quantity and expiry → confirm quality → Release to Ready Stock.'],
      packing:['Ready Stock → Reserve for Order → choose an eligible order line and quantity → Confirm reservation. Release an unused allocation from the order line’s Ready stock panel.'],
      admin:['Use Ready Stock to check quantity and expiry or choose Reserve for Order for an eligible line. Release unused reservations from the source order.']
    },
    tips:['Reservations must match the branch, flavour and weight. The batch must still be valid on the order’s due date.']
  },
  branch: {
    terms:['branch order','branch transfer','receiving branch','sending branch','receive cakes','short quantity','branch shortage'],
    roles:{
      packing:['Branch Orders → + New Branch Order. The Fulfilment branch becomes Sending branch and the Booking branch becomes Receiving branch. Record dispatch and receipt against the same order.','Use Receive cakes for what arrived and Short quantity with Shortage reason for missing cakes.'],
      production:['Open Branch Orders or Production Sheet. Prepare the cake lines for the sending branch. Packing records dispatch, receiving and shortages.']
    }
  },
  dispatch: {
    terms:['assign rider','reassign rider','dispatch order','confirm dispatch','packing verification','verify packing','packing handoff','dispatch queue','counter handover'],
    roles:{
      packing:['Open a prepared order → Record packing checks → another authorised staff member uses Verify packing → Assign rider → Confirm dispatch to rider.','Pickup uses Confirm counter handover. Rider assignment needs verified packing and a rider in scope.'],
    }
  },
  delivery: {
    terms:['my deliveries','delivery flow','accept pickup','mark arrived','record proof','failed delivery','request return','delivery proof','out for delivery'],
    roles:{
      rider:['My Deliveries → Open Order → Accept pickup → Start delivery → Mark arrived → Record proof & deliver. The order needs to be assigned to you and you need an active shift at its branch.','If handoff fails, use Report failed delivery. If you already took custody, Request return records the move back to Packing.'],
      admin:['Open Delivery to inspect assignment and progress. Review the saved dispatch, pickup acknowledgement and delivery events. Use the source order for eligible reassignment or return handling.']
    }
  },
  shift: {
    terms:['start shift','shift engane start','ഷിഫ്റ്റ്','my shift','end shift','rider shifts','swap assets','company phone','vehicle selection','asset in use','retire a vehicle'],
    roles:{
      rider:['My Shift → Start shift. Choose the branch, an available Company phone and a Vehicle. Swap assets needs a reason. Review open deliveries and cash before End shift.'],
      admin:['Rider shifts → Add asset. Manage Company phone or Vehicle assignments. An in-use asset cannot be retired until its assignment ends.']
    }
  },
  invoices: {
    terms:['invoice report','invoice evide','ഇൻവോയ്സ്','invoice pdf','view invoice','invoice number','packing slip','download pdf','print invoice','thermal print','a4 invoice'],
    tips:['Open the issued document with View Invoice. In the invoice drawer, use Download PDF, Print A4 or Print thermal. The packing slip is a separate internal document.','When checking a historic invoice, use its issued number and recorded figures. Check Pending verification when a new payment has not reached the verified balance.']
  },
  cash: {
    terms:['receivables','cash settlements','cash handover','customer advance','verify advance','record payment','pending verification','company upi','collection due','customer balance'],
    roles:{
      admin:['Receivables & Cash shows pending payment checks, advances and cash handovers. Record advance creates an entry that another authorised staff member can Verify advance.','Verify payment entry is for checking the reported amount and evidence. Direct company UPI stays separate from the rider cash ledger.'],
      rider:['From My Deliveries, open your assigned order. Use + Record Payment when available. Enter the actual amount and method. For UPI, use the transaction reference.','Cash Settlements shows cash awaiting handover. Report cash handover records the amount actually handed over for independent verification.']
    }
  },
  reports: {
    terms:['reports and analytics','reports & analytics','production reports','packing reports','date range','report filters','chart period','daily closing','weekly owner review','compare periods'],
    tips:['Use the date, brand and branch filters to narrow the records. The app compares selected and prior periods. A missing figure can mean the scope has no matching records.']
  },
  alerts: {
    terms:['alerts','alert badge','dismiss alert','clear alert','acknowledge notification','order reminder'],
    tips:['Open Alerts and follow the source-order link. Acknowledging a reminder clears that alert from your view. It does not acknowledge a workflow handoff or change the order status.']
  },
  exceptions: {
    terms:['today exceptions','today’s exceptions','todays exceptions','overdue order','stuck order','branch shortages','unsettled rider cash'],
    tips:['Open the source record from Today’s Exceptions to see the responsible team and available next action. Older unresolved orders can stay in the list.']
  },
  tv: {
    terms:['tv mode','wall display','tv wallpaper','tv counts','idle timer','tv inactivity'],
    tips:['Use Open TV Mode after selecting the display scope. The four widgets show counts. The signed-in workspace is where staff review individual order records.']
  },
  settings: {
    terms:['business settings','printer width','brand names','opening hours','branch settings','business logo','change business profile','ezzu sources','model settings','default lead time'],
    tips:['Business Settings has business identity, branch details, stock and order defaults, printing, and Ezzu Sources & Feedback. Review the correct branch and Save. Model credentials belong on the server.']
  },
  inspect: {
    terms:['switch workspace','view a staff workspace','inspect staff queue','view as rider','read-only queue'],
    tips:['Open Switch Workspace → select Workspace, Branch and Staff member → View queue. The inspected view is read-only and stays under your Admin sign-in.']
  },
  accounts: {
    title:'My Account', action:'my-account', terms:['my account','change password','lost password','password recovery','account settings'],
    tips:['Use My Account → Change Password to update your password. If you cannot sign in, ask Admin for a one-time reset link. Enter passwords only in the secure form.']
  },
  problems: {
    title:'Report a Problem', action:'ask-report', terms:['problem report','ticket status','my reports','report bug','report a problem'],
    tips:['Report a Problem allows a description, an authorised order link and an optional screenshot. Open My reports to check your ticket status.']
  }
};

const normalizeSearch=value=>value.toLowerCase().normalize('NFKC').replace(/[’']/g,'').replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();

function handbookEntry(key,role) {
  if(!Object.hasOwn(handbook,key)) return null;
  const entry=handbook[key];
  const page=pageGuide(entry.screen || key,role);
  if(!page && !entry.action) return null;
  const guidance=entry.roles?.[role];
  if(entry.roles && !guidance && !entry.tips) return null;
  const title=entry.title || page.links[0].label;
  const links=entry.action?[{label:title,action:entry.action}]:page.links;
  return {key,title,terms:entry.terms,text:[...(guidance || [page?.text]),...(entry.tips || [])].filter(Boolean),links};
}

export function appHandbook(role,{question,key,previous,browseOnly=false}={}) {
  const q=normalizeSearch(question || '');
  const entries=Object.keys(handbook).map(id=>handbookEntry(id,role)).filter(Boolean);
  if(key) {
    const entry=handbookEntry(key,role);
    return entry?{text:entry.text.join('\n\n'),links:entry.links,key:entry.key}:null;
  }
  if(/^(?:app guide|(?:show|open) (?:the )?app guide|what can you help me with(?: in accadio)?|how does (?:this app|accadio) work|tell me about this (?:web ?site|app))$/.test(q)) {
    return {text:'I can walk you through your ACCADIO workspace, explain its fields and check orders you can access. Pick a topic to get started. 💚',
      links:entries.map(entry=>({label:entry.title,action:'learn:'+entry.key}))};
  }
  if(browseOnly) return null;
  const followup=/^(?:tell me more(?: about (?:it|that))?|where (?:is it|do i find (?:it|that))|how do i open (?:it|that)|what (?:does that mean|should i do there)|show me the steps|ath evide|athu evide|കൂടുതൽ പറയൂ)$/.test(q);
  if(followup && previous) {
    const entry=handbookEntry(previous,role);
    if(entry) return {text:entry.text.join('\n\n'),links:entry.links,key:entry.key};
  }
  if(!q || /^(?:write|translate|create|compare|invent|draft)\b|\b(?:stock market|stock price|role playing|tv series|tv show)\b/.test(q)) return null;
  const words=' '+q+' ';
  let best, longest=0;
  for(const entry of entries) {
    const terms=[entry.title,...entry.terms].map(normalizeSearch);
    for(const term of terms) {
      if(term.length<5 || term.length<=longest || !words.includes(' '+term+' ')) continue;
      if(!term.includes(' ') && q!==term && !/\b(?:accadio|workspace|app|screen|page|open|find|filter|use|where|what|why|how)\b/.test(q)) continue;
      best=entry;
      longest=term.length;
    }
  }
  return best?{text:best.text.join('\n\n'),links:best.links,key:best.key}:null;
}
