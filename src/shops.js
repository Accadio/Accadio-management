export const shops = {
  central: {name:'Accadio The Bake Cafe',brand:'accadio'},
  caramello: {name:'Caramello Cakestry',brand:'caramello'},
  lavanya: {name:'Lavanya',brand:'lavanya'}
};

// The shop and brand IDs are existing records. This never provisions locations.
export const shopBrand = location => Object.hasOwn(shops,location) ? shops[location].brand : null;
export const shopName = (location,fallback) => Object.hasOwn(shops,location) ? shops[location].name : fallback;
export const shopBrandSQL = location => `CASE ${location} ${Object.entries(shops).map(([id,s])=>
  `WHEN '${id}' THEN '${s.brand}'`).join(' ')} END`;
