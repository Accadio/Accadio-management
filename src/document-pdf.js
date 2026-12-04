import 'regenerator-runtime/runtime.js';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import qrcode from 'qrcode-generator';
import latin from './fonts/NotoSans-Regular.ttf';
import malayalam from './fonts/NotoSansMalayalam-Regular.ttf';
import defaultLogo from '../public/accadio.png';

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
  function wrap(text,size,bold=false) {
    const rows=[];let parts=[],span=0;
    const flush=()=>{rows.push({parts,size,bold});parts=[];span=0;};
    for(const word of String(text).match(/[^\S\n]+|\n|[^\s]+/gu)||[]) {
      if(word==='\n'){flush();continue;}
      if(!span && !word.trim())continue;
      const f=font(word), w=f.widthOfTextAtSize(word,size);
      if(span && w+span>usable)flush();
      if(!word.trim()&&!span)continue;
      const tokens=w>usable?[...graphemes.segment(word)].map(t=>t.segment):[word];
      for(const token of tokens) {
        const face=font(token), advance=face.widthOfTextAtSize(token,size);
        if(span && span+advance>usable)flush();
        if(token.trim())parts.push({text:token,font:face,x:span});
        span+=advance;
      }
    }
    if(parts.length)flush();
    return rows;
  }
  const groups=doc.blocks.map((b,i)=>({
    border:true,rows:[...(b.title?wrap(b.title,i===0?15:10.5,true):[]),
      ...b.lines.flatMap(l=>wrap(l,l.startsWith('Cake message')?10.5:9.5,l.startsWith('Cake message')))]
  }));
  const branding={rows:[
    ...wrap(doc.title,12,true),...wrap(doc.issuerName||'',10.5,true),...(doc.reprint?wrap('Reprint',9.5,true):[])
  ]};
  const image=doc.kind==='invoice'&&(logo||doc.defaultLogo)?await pdf.embedPng(logo||defaultLogo):null;
  const mark=image?.scaleToFit(28*mm,12*mm);
  if(mark)branding.mark=mark;
  groups.unshift(branding);
  if(doc.kind==='packing'&&origin&&!doc.sample){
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
      if(!logo)page.drawRectangle({x:margin,y:y-group.mark.height,width:group.mark.width,height:group.mark.height,color:ink});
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
