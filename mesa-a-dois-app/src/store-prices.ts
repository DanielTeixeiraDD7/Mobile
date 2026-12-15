import {priceEstimate} from './shopping'

export const stores=[
 {id:'continente',name:'Continente',url:'https://www.continente.pt/'},
 {id:'intermarche',name:'Intermarché',url:'https://intermarche.pt/'},
 {id:'lidl',name:'Lidl',url:'https://www.lidl.pt/c/folhetos/s10020672'},
 {id:'pingodoce',name:'Pingo Doce',url:'https://www.pingodoce.pt/'},
] as const
export type StoreId=typeof stores[number]['id']
export const observedOn='2026-12-15'
export const observedUntil='2026-12-22'
type Reference={cents:number;pack:number;label:string;url:string}
const ct='https://www.continente.pt/'
const references:Record<string,Reference> = {
 'Massa|g':{cents:69,pack:500,label:'Esparguete Continente · 500 g',url:ct+'supermercado/mercearia/arroz-massa-e-farinha/massa/esparguete/'},
 'Arroz|g':{cents:115,pack:1000,label:'Arroz Agulha Continente · 1 kg',url:ct+'supermercado/mercearia/arroz-massa-e-farinha/arroz/agulha/'},
 'Ovos|un.':{cents:179,pack:6,label:'Ovos de Solo M Continente · 6 un.',url:ct+'supermercado/laticinios-e-ovos/ovos/'},
 'Atum em lata|un.':{cents:99,pack:1,label:'Atum em óleo Continente · lata de 120 g',url:ct+'supermercado/mercearia/conservas/atum/atum-em-oleo/'},
 'Batata|g':{cents:399,pack:3000,label:'Batata branca Continente · 3 kg',url:ct+'supermercado/frutas-e-legumes/legumes/batata/continente-2/'},
}
export function catalogQuote(store:StoreId,id:string,quantity:number|string,day:string){
 if(store!=='continente'||typeof quantity!=='number'||day<observedOn||day>=observedUntil) return null
 const ref=references[id]
 if(!ref)return null
 const total=priceEstimate(quantity,ref.cents/100,ref.pack)
 return total===null?null:{...ref,total}
}
