import { ensure, query } from './shared.js';

export function printDimensions(input) {
  const paper=Number(input.paper), margin=Number(input.margin), usable=Number(input.usable);
  ensure([58,76,80].includes(paper),'Choose 58 mm, 76 mm or 80 mm paper.');
  ensure(Number.isFinite(margin)&&margin>=2&&margin<=8,'Enter a margin between 2 and 8 mm.');
  ensure(Number.isFinite(usable)&&usable>=35&&usable+2*margin<=paper,
    'Usable width plus both margins must fit the paper.');
  return {paper,margin,usable};
}

export async function printSettings(db,user) {
  const saved=await query(db,`SELECT target FROM control_audit WHERE demo=? AND action='Thermal printing settings'
    ORDER BY at DESC,rowid DESC LIMIT 1`,user.demo).first();
  return saved?JSON.parse(saved.target):{paper:76,margin:3,usable:68};
}

export function printFormat(prefs,format) {
  if(format==='a4')return {paper:210,margin:17,usable:176,height:297,a4:true};
  if(['58','76','80'].includes(format)) {
    const paper=Number(format);
    if(paper!==prefs.paper)return {paper,margin:3,usable:paper-8};
  }
  return prefs;
}
