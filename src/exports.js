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
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':`<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${doc}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${doc}"><sheets><sheet name="Register" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${doc}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${main}"><sheetData>${rows.map((row,i)=>`<row r="${i+1}">${row.map((value,j)=>{
      const ref=String.fromCharCode(65+j)+(i+1);
      return typeof value==='number' ? `<c r="${ref}"><v>${value}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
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
