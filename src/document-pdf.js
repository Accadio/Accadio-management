import { invoiceColors,invoiceColumns,invoiceLabels } from './invoice-layout.js';
import 'regenerator-runtime/runtime.js';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import qrcode from 'qrcode-generator';
import latin from './fonts/NotoSans-Regular.ttf';
import malayalam from './fonts/NotoSansMalayalam-Regular.ttf';
import defaultLogo from '../public/invoice-logo.png';
import monochromeLogo from '../public/invoice-logo-mono.png';

const mm=72/25.4;
const ink=rgb(0,0,0);
const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'});
const isMalayalam=/[\u0d00-\u0d7f]/u;

export async function documentPdf(doc,dim,{logo,origin}={}) {
  const pdf=await PDFDocument.create();
  pdf.setTitle(doc.title+' · '+doc.heading);
  pdf.registerFontkit(fontkit);
  const [en,ml]=await Promise.all([pdf.embedFont(latin,{subset:true}),pdf.embedFont(malayalam,{subset:true})]);
  const width=dim.paper*mm, margin=dim.margin*mm, usable=dim.usable*mm;
  const font=text=>isMalayalam.test(text)?ml:en;
  function wrap(text,size,bold=false,available=usable) {
    const rows=[];let parts=[],span=0;
    const flush=()=>{rows.push({parts,size,bold});parts=[];span=0;};
    for(const word of String(text).match(/[^\S\n]+|\n|[^\s]+/gu)||[]) {
      if(word==='\n'){flush();continue;}
      if(!span && !word.trim())continue;
      const f=font(word), w=f.widthOfTextAtSize(word,size);
      if(span && w+span>available)flush();
      if(!word.trim()&&!span)continue;
      const tokens=w>available?[...graphemes.segment(word)].map(t=>t.segment):[word];
      for(const token of tokens) {
        const face=font(token), advance=face.widthOfTextAtSize(token,size);
        if(span && span+advance>available)flush();
        if(token.trim())parts.push({text:token,font:face,x:span});
        span+=advance;
      }
    }
    if(parts.length)flush();
    return rows;
  }
  if(dim.a4 && doc.kind==='invoice')return premiumPdf(pdf,doc,{width,margin,usable,wrap,logo});
  const groups=doc.blocks.map((b,i)=>({
    border:true,rows:[...(b.title?wrap(b.title,i===0?15:10.5,true):[]),
      ...b.lines.flatMap(l=>wrap(l,l.startsWith('Cake message')?10.5:9.5,l.startsWith('Cake message')))]
  }));
  const branding={rows:[
    ...wrap(doc.title,12,true),...wrap(doc.issuerName||'',10.5,true),...(doc.reprint?wrap('Reprint',9.5,true):[])
  ]};
  const image=doc.kind==='invoice'&&(logo||doc.defaultLogo)?await pdf.embedPng(logo||monochromeLogo):null;
  const mark=image?.scaleToFit(28*mm,12*mm);
  if(mark)branding.mark=mark;
  groups.unshift(branding);
  if(doc.kind==='delivery'&&origin&&!doc.sample){
    const code=qrcode(0,'M');code.addData(origin+'/?handover='+encodeURIComponent(doc.id));code.make();
    groups.push({rows:wrap('Staff handover QR code',9.5),border:true,code});
  }
  const blockHeight=group=>group.rows.reduce((n,row)=>n+row.size*1.43,0)+8+
    (group.mark?group.mark.height+5:0)+(group.code?80:0);
  const height=dim.a4?297*mm:Math.ceil((2*margin+4+groups.reduce((n,g)=>n+blockHeight(g),0))/mm)*mm;
  let page,y;
  function start() { page=pdf.addPage([width,height]);y=height-margin; }
  start();
  for(const group of groups) {
    if(dim.a4 && y<height-margin && y-blockHeight(group)<margin)start();
    if(group.border){
      page.drawLine({start:{x:margin,y},end:{x:margin+usable,y},thickness:.55,color:ink});
      y-=4;
    }
    if(group.mark) {
      page.drawImage(image,{x:margin,y:y-group.mark.height,...group.mark});
      y-=group.mark.height+5;
    }
    for(const row of group.rows){
      if(dim.a4&&y-row.size*1.43<margin)start();
      y-=row.size;
      for(const part of row.parts){
        const options={x:margin+part.x,y,font:part.font,size:row.size,color:ink};
        page.drawText(part.text,options);
        if(row.bold)page.drawText(part.text,{...options,x:options.x+.16});
      }
      y-=row.size*.43;
    }
    if(group.code) {
      const count=group.code.getModuleCount(),dot=72/count;
      for(let r=0;r<count;r++)for(let c=0;c<count;c++)if(group.code.isDark(r,c)){
        page.drawRectangle({x:margin+4+c*dot,y:y-4-(r+1)*dot,width:dot,height:dot,color:ink});
      }
      y-=80;
    }
    y-=group.border?4:8;
  }
  return pdf.save();
}


const channel=value=>[1,3,5].map(offset=>parseInt(value.slice(offset,offset+2),16)/255);
const pigment=value=>rgb(...channel(value));
async function premiumPdf(pdf,doc,{width,margin,usable,wrap,logo}) {
  const theme=Object.fromEntries(Object.entries(invoiceColors).map(([name,value])=>[name,pigment(value)]));
  const height=297*mm,{header,customer,items,totals,balance,status,footer}=doc.invoice;
  const image=(logo||doc.defaultLogo)?await pdf.embedPng(logo||defaultLogo):null;
  const mark=image?.scaleToFit(94,31);
  const widths=invoiceColumns.map(value=>value*usable);
  const lineHeight=rows=>rows.reduce((total,row)=>total+row.size*1.43,0);
  let page,y;
  function draw(rows,x,top,color=theme.ink,right=0) {
    for(const row of rows) {
      top-=row.size;
      const last=row.parts.at(-1);
      const measured=last?last.x+last.font.widthOfTextAtSize(last.text,row.size):0;
      for(const part of row.parts) {
        const options={x:x+part.x+(right?right-measured:0),y:top,font:part.font,size:row.size,color};
        page.drawText(part.text,options);
        if(row.bold)page.drawText(part.text,{...options,x:options.x+.15});
      }
      top-=row.size*.43;
    }
    return top;
  }
  function rule(x,right,top) {
    page.drawLine({start:{x,y:top},end:{x:right,y:top},thickness:.7,color:theme.line});
  }
  function sheet() {
    page=pdf.addPage([width,height]);y=height-margin;
    const size=82,stripes=100;
    for(let i=0;i<stripes;i++){
      const t=i/(stripes-1), left=t<.68?channel(invoiceColors.forest):channel(invoiceColors.emerald);
      const right=t<.68?channel(invoiceColors.emerald):channel(invoiceColors.leaf);
      const mix=t<.68?t/.68:(t-.68)/.32;
      const color=rgb(...left.map((v,j)=>v+(right[j]-v)*mix));
      page.drawRectangle({x:margin+i*usable/stripes,y:y-size,width:usable/stripes+.16,height:size,color});
    }
    if(mark) {
      if(logo)page.drawRectangle({x:margin+16,y:y-52,width:mark.width+6,height:mark.height+6,color:theme.white});
      page.drawImage(image,{x:margin+(logo?19:16),y:y-49,...mark});
    }
    draw(wrap(doc.issuerName,10,true,usable*.45),margin+16,y-(mark?56:28),theme.white);
    const half=usable*.5-18;
    let top=draw(wrap(doc.title,20,true,half),margin+usable*.5,y-15,theme.white,half);
    top=draw(wrap(doc.heading,13,true,half),margin+usable*.5,top-4,theme.white,half);
    if(doc.reprint)draw(wrap('Reprint',8,false,half),margin+usable*.5,top-4,theme.white,half);
    y-=size+18;
  }
  function columns() {
    const bar=28;
    draw(wrap('ITEMS',9,true,usable),margin,y,theme.muted);
    y-=17;
    page.drawRectangle({x:margin,y:y-bar,width:usable,height:bar,color:theme.pale});
    let x=margin;
    invoiceLabels.forEach((label,index)=>{
      draw(wrap(label,9,true,widths[index]-12),x+(index?5:10),y-7,theme.muted,index?widths[index]-12:0);
      x+=widths[index];
    });
    y-=bar;
  }
  function pairLines(pairs,w) {
    return pairs.map(([label,value])=>[
      wrap(label,9,false,w*.51),wrap(value,9.5,true,w*.45)
    ]);
  }
  function pairsHeight(pairs){
    return pairs.reduce((sum,[left,right])=>sum+Math.max(lineHeight(left),lineHeight(right))+4,0);
  }
  function pairsDraw(pairs,x,top,w) {
    for(const [left,right] of pairs)top=Math.min(draw(left,x,top,theme.muted),
      draw(right,x+w*.54,top,theme.ink,w*.46))-4;
    return top;
  }
  sheet();
  const gap=18,left=usable*.54-gap/2,right=usable-left-gap;
  const customerRows=[...wrap(customer.name,13,true,left-24),
    ...customer.lines.flatMap(([label,value])=>wrap(label+' · '+value,9.5,false,left-24))];
  const headPairs=pairLines(header,right-24);
  const intro=Math.max(lineHeight(customerRows),pairsHeight(headPairs))+41;
  page.drawRectangle({x:margin,y:y-intro,width:left,height:intro,borderColor:theme.line,borderWidth:.7});
  page.drawRectangle({x:margin+left+gap,y:y-intro,width:right,height:intro,color:theme.pale});
  draw(wrap('CUSTOMER',9,true,left-24),margin+12,y-11,theme.muted);
  draw(customerRows,margin+12,y-29);
  draw(wrap('ORDER DETAILS',9,true,right-24),margin+left+gap+12,y-11,theme.muted);
  pairsDraw(headPairs,margin+left+gap+12,y-29,right-24);
  y-=intro+20;
  columns();
  for(const item of items) {
    const itemRows=[...wrap(item.name,12,true,widths[0]-20),...item.details.flatMap(([label,value])=>
      wrap(label?label+' · '+value:value,label==='Cake message'?10:9,label==='Cake message',widths[0]-20))];
    const numeric=[item.quantity,item.price,item.amount].map((value,i)=>wrap(value,9.5,i===2,widths[i+1]-12));
    const size=Math.max(lineHeight(itemRows),...numeric.map(lineHeight))+19;
    if(y-size<margin){sheet();columns();}
    page.drawRectangle({x:margin,y:y-size,width:widths[0],height:size,color:pigment('#f7faf7')});
    page.drawRectangle({x:margin,y:y-size,width:2,height:size,color:theme.line});
    draw(itemRows,margin+10,y-8,theme.forest);
    let x=margin+widths[0];
    numeric.forEach((rows,i)=>{
      draw(rows,x+5,y-9,theme.ink,widths[i+1]-12);
      x+=widths[i+1];
    });
    y-=size;rule(margin,margin+usable,y);
  }
  const payWidth=usable*.62,payLeft=margin+usable-payWidth;
  const payPairs=pairLines(totals,payWidth-24);
  const foot=footer.flatMap(line=>wrap(line,9,false,usable));
  const needed=pairsHeight(payPairs)+105+lineHeight(foot);
  if(y-needed<margin)sheet();
  y-=18;rule(payLeft,margin+usable,y);
  draw(wrap('PAYMENT SUMMARY',9,true,payWidth),payLeft+12,y-12,theme.muted);
  y=pairsDraw(payPairs,payLeft+12,y-30,payWidth-24)-7;
  page.drawRectangle({x:payLeft,y:y-48,width:payWidth,height:48,color:theme.forest});
  draw(wrap('Balance due',9,false,payWidth),payLeft+12,y-8,theme.white);
  draw(wrap(balance,18,true,payWidth*.56),payLeft+12,y-20,theme.white);
  draw(wrap(status,9,true,payWidth*.34),payLeft+payWidth*.60,y-17,theme.white,payWidth*.34);
  y-=62;
  if(foot.length){rule(margin,margin+usable,y);draw(foot,margin,y-9,theme.muted);}
  return pdf.save();
}
