import logo from '../public/accadio.png';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import latin from './fonts/NotoSans-Regular.ttf';
import malayalam from './fonts/NotoSansMalayalam-Regular.ttf';
import { strToU8, zipSync } from 'fflate';

const xml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
export function workbook(rows) {
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const doc = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files = {
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':`<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${doc}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${doc}"><sheets><sheet name="Register" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${doc}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${main}"><sheetData>${rows.map((row,i)=>`<row r="${i+1}">${row.map((value,j)=>{
      const ref=String.fromCharCode(65+j)+(i+1);
      if(value instanceof Date)return `<c r="${ref}" t="d"><v>${value.toISOString()}</v></c>`;
      return typeof value==='number'  ? `<c r="${ref}"><v>${value}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    }).join('')}</row>`).join('')}</sheetData></worksheet>`
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name,data])=>[name,strToU8(data)])));
}

export async function pdfRegister(title,lines) {
  const pdf=await PDFDocument.create();
  pdf.setTitle(title);
  pdf.registerFontkit(fontkit);
  const [en,ml]=await Promise.all([pdf.embedFont(latin,{subset:true}),pdf.embedFont(malayalam,{subset:true})]);
  let page,y;
  function newPage() { page=pdf.addPage([595,842]);y=793; }
  newPage();
  for (const [i,line] of [title,...lines].entries()) {
    const size=i===0?19:10;
    let x=40;
    for (const token of String(line).split(/(\s+)/)) {
      const runs=token.match(/[\u0d00-\u0d7f\u200c\u200d]+|[^\u0d00-\u0d7f\u200c\u200d]+/gu)??[];
      for (const run of runs) {
        const font=/[\u0d00-\u0d7f]/u.test(run)?ml:en;
        for (const piece of run.match(/.{1,54}/gu)??[]) {
          const width=font.widthOfTextAtSize(piece,size);
          if (x+width>555) {x=40;y-=18;}
          if (y<50) newPage();
          page.drawText(piece,{font,size,x,y});x+=width;
        }
      }
    }
    y-=i===0?32:20;
    if(y<50)newPage();
  }
  return pdf.save();
}

export async function customerInvoicePdf(data, image = logo) {
  const pdf=await PDFDocument.create();
  const d=data.document;
  const mark=await pdf.embedPng(image);
  pdf.setTitle('Customer Invoice '+d.invoice_number);
  pdf.registerFontkit(fontkit);
  const [en,ml]=await Promise.all([pdf.embedFont(latin,{subset:true}),pdf.embedFont(malayalam,{subset:true})]);
  const green=rgb(.075,.25,.18), muted=rgb(.27,.36,.31), rule=rgb(.77,.82,.78);
  const amount=n=>'INR '+(n/100).toFixed(2);
  let page,y;
  function words(value,x,top,width,size=10,color=green) {
    let left=x;
    for(const part of String(value).match(/[\u0d00-\u0d7f\u200c\u200d]+|\s+|[^\s\u0d00-\u0d7f\u200c\u200d]+/gu)||[]) {
      const font=/[\u0d00-\u0d7f]/.test(part)?ml:en;
      const chunks=font.widthOfTextAtSize(part,size)>width?Array.from(part):[part];
      for(const chunk of chunks){
        const w=font.widthOfTextAtSize(chunk,size);
        if(left+w>x+width){top-=size+4;left=x;}
        if(chunk.trim())page.drawText(chunk,{x:left,y:top,size,font,color});
        left+=w;
      }
    }
    return top;
  }
  function start(){
    page=pdf.addPage([595,842]);
    // Show the white artwork against ink while preserving its transparent square canvas.
    page.drawRectangle({x:40,y:755,width:136,height:68,color:rgb(.118,.290,.212)});
    const size=mark.scaleToFit(123,123);
    page.drawImage(mark,{x:108-size.width/2,y:789-size.height/2,...size});
    words('CUSTOMER INVOICE',375,789,177,12);words(d.invoice_number,375,766,177,14);
    page.drawLine({start:{x:40,y:747},end:{x:555,y:747},color:green,thickness:1.2});y=721;
  }
  function headings(){
    page.drawRectangle({x:40,y:y-7,width:515,height:23,color:rgb(.93,.95,.92)});
    ['Cake / weight','Qty','Unit price','Amount'].forEach((v,i)=>words(v,[46,318,367,468][i],y,95));y-=30;
  }
  start();y=words(d.brand_name+' · '+d.booking_name,40,y,515)-24;
  if(d.issuer?.name) y=words(d.issuer.name,40,y,515,12)-18;
  if(d.issuer?.address) y=words(d.issuer.address,40,y,515)-16;
  if(d.issuer?.contact) y=words(d.issuer.contact,40,y,515)-16;
  y=words('Billed to '+d.state.customer,40,y,515,13)-22;
  y=words('Order '+d.number+'   ·   Issued '+data.issuedAt.slice(0,10),40,y,515,10,muted)-35;
  headings();
  for(const l of d.state.lines){
    if(y<140){start();headings();}
    const bottom=words(l.flavour+' · '+l.weight,46,y,255);
    words(l.quantity,318,y,45);words(amount(l.price),367,y,94);words(amount(l.price*l.quantity),468,y,86);
    y=bottom-12;page.drawLine({start:{x:40,y},end:{x:555,y},color:rule,thickness:.5});y-=17;
  }
  if(y<175)start();
  for(const [label,n] of [['Delivery',d.state.deliveryCharge],['Discount',d.state.discount],['Total',data.current.total],['Verified payments',data.current.verified],['Balance due',data.current.due]]){
    words(label,265,y,155,11);words(amount(n),421,y,134,11);y-=23;
  }
  if(d.issuer?.paymentDetails) {
    if(y<120) start();
    words('Payment details · '+d.issuer.paymentDetails,40,y-14,515,10,muted);
  }
  return pdf.save();
}

// A4 landscape. Repeat column labels after every page break.
export async function pdfTable(title,metadata,columns,rows){
  const pdf=await PDFDocument.create();
  pdf.setTitle(title);
  pdf.registerFontkit(fontkit);
  const [latinFont,malayalamFont]=await Promise.all([pdf.embedFont(latin,{subset:true}),pdf.embedFont(malayalam,{subset:true})]);
  const widths=[108,88,118,145,146,158];
  let page,y;
  function cell(text,x,top,width,size){
    let left=x;
    for(const ch of String(text)){
      const font=/[\u0d00-\u0d7f]/.test(ch)?malayalamFont:latinFont;
      const advance=font.widthOfTextAtSize(ch,size);
      if(left+advance>x+width){left=x;top-=size+3;}
      page.drawText(ch,{x:left,y:top,font,size});left+=advance;
    }
    return top;
  }
  function newPage(){
    page=pdf.addPage([842,595]); y=554;
    cell(title,34,y,700,17);cell(pdf.getPageCount(),782,y,30,9);y-=24;
    for(const line of metadata)y=cell(line,34,y,764,9)-15;
    let x=34,low=y;
    columns.forEach((s,i)=>{low=Math.min(low,cell(s,x,y,widths[i]-8,10));x+=widths[i];});
    y=low-18;
  }
  newPage();
  for(const row of rows){
    if(y<48)newPage();
    let x=34,low=y;
    row.forEach((v,i)=>{low=Math.min(low,cell(v instanceof Date?v.toISOString().slice(0,10):v,x,y,widths[i]-8,10));x+=widths[i];});
    y=low-18;
  }
  return pdf.save();
}
