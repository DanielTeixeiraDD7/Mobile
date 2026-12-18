import {priceEstimate} from './shopping'

export const stores=[
 {id:'continente',name:'Continente',url:'https://www.continente.pt/'},
 {id:'intermarche',name:'Intermarché',url:'https://intermarche.pt/'},
 {id:'lidl',name:'Lidl',url:'https://www.lidl.pt/c/folhetos/s10020672'},
 {id:'pingodoce',name:'Pingo Doce',url:'https://www.pingodoce.pt/'},
] as const
export type StoreId=typeof stores[number]['id']
export type Reference={
 store:StoreId; id:string; cents:number; pack:number; label:string; url:string
 observedOn:string; until:string; scope:'online'|'nacional'; format:'pack'|'kg'
 offer?:{from:string;through:string;terms:string;condition:'none'|'card'|'credit'|'lot'}
}
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
const domains:Record<StoreId,RegExp>={
 continente:/^(www\.)?continente\.pt$/, intermarche:/^(www\.)?intermarche\.pt$/,
 lidl:/^(www\.)?lidl\.pt$/, pingodoce:/^(www\.)?pingodoce\.pt$/,
}
export function parseCatalog(raw:unknown):Reference[]{
 if(!raw||typeof raw!=='object'||!('version' in raw)||raw.version!==1||!('references' in raw)||!Array.isArray(raw.references)||raw.references.length>1000)return []
 return raw.references.filter((r):r is Reference=>{
  if(!r||!stores.some(s=>s.id===r.store)||typeof r.id!=='string'||typeof r.label!=='string'||!r.label||typeof r.url!=='string'||!Number.isSafeInteger(r.cents)||r.cents<1||r.cents>1000000||!Number.isSafeInteger(r.pack)||r.pack<1||!date(r.observedOn)||!date(r.until)||r.until<r.observedOn)return false
  if(r.scope!=='online'&&r.scope!=='nacional')return false
  if(r.format!=='pack'&&(r.format!=='kg'||r.pack!==1000||!r.id.endsWith('|g')))return false
  if(r.offer&&(!date(r.offer.from)||!date(r.offer.through)||r.offer.through<r.offer.from||!['none','card','credit','lot'].includes(r.offer.condition)||typeof r.offer.terms!=='string'))return false
  if(r.scope==='nacional'&&!r.offer)return false
  try{const u=new URL(r.url);return u.protocol==='https:'&&!u.username&&!u.password&&domains[r.store as StoreId].test(u.hostname)}catch{return false}
 })
}
export const isCurrent=(r:Reference,day:string)=>r.observedOn<=day&&day<=r.until&&(!r.offer||(r.offer.from<=day&&day<=r.offer.through))
export async function fetchCatalog(){
 const res=await fetch(import.meta.env.BASE_URL+'weekly-prices.json',{cache:'no-cache',credentials:'omit'})
 if(!res.ok)throw new Error('price feed unavailable')
 return parseCatalog(await res.json())
}
export function catalogQuote(refs:Reference[],store:StoreId,id:string,quantity:number|string,day:string){
 if(typeof quantity!=='number'||!Number.isFinite(quantity)||quantity<=0)return null
 const ref=refs.filter(r=>r.store===store&&r.id===id&&isCurrent(r,day)&&(!r.offer||r.offer.condition==='none')).sort((a,b)=>b.observedOn.localeCompare(a.observedOn))[0]
 if(!ref)return null
 const total=ref.format==='kg'?Math.round(quantity*ref.cents/1000):priceEstimate(quantity,ref.cents/100,ref.pack)
 return total===null||total>1000000?null:{...ref,total}
}
