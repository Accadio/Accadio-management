import { PDFDocument } from 'pdf-lib';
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
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':`<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${doc}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${doc}"><sheets><sheet name="Register" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${doc}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${doc}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml':`<styleSheet xmlns="${main}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" numFmtId="14" applyNumberFormat="1"/><xf xfId="0" numFmtId="22" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${main}"><sheetData>${rows.map((row,i)=>`<row r="${i+1}">${row.map((value,j)=>{
      const ref=String.fromCharCode(65+j)+(i+1);
      if(value instanceof Date){
        const serial=value.getTime()/86400000+25569;
        return `<c r="${ref}" s="${Number.isInteger(serial)?1:2}"><v>${serial}</v></c>`;
      }
      return typeof value==='number'  ? `<c r="${ref}"><v>${value}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    }).join('')}</row>`).join('')}</sheetData></worksheet>`
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name,data])=>[name,strToU8(data)])));
}

// A4 landscape. Repeat column labels after every page break.
export async function pdfTable(title,metadata,columns,rows){
  const pdf=await PDFDocument.create();
  pdf.setTitle(title);
  pdf.registerFontkit(fontkit);
  const [latinFont,malayalamFont]=await Promise.all([pdf.embedFont(latin,{subset:true}),pdf.embedFont(malayalam,{subset:true})]);
  const widths=columns.length===7?[122,118,100,100,100,100,123]:[108,88,118,145,146,158];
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
