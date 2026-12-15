type PriceRow = { checked: boolean; paid: number | null; estimate: number | null }

export function estimateTotal(rows: PriceRow[], budget: number) {
 let paid=0, projected=0, unpriced=0, missingPaid=0
 for(const row of rows){
  const confirmed=row.checked ? row.paid : null
  const projectedLine=confirmed ?? row.estimate
  if(projectedLine===null)unpriced++
  else projected+=projectedLine
  if(confirmed!==null)paid+=confirmed
  if(row.checked&&confirmed===null)missingPaid++
 }
 return {paid,projected,unpriced,missingPaid,remaining:budget-projected}
}

export function priceEstimate(quantity: number, price: number, pack: number | null) {
 if(!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(price)||price<0||price>10000) return null
 if(pack!==null&&(!Number.isFinite(pack)||pack<=0))return null
 const units=pack===null?quantity:Math.ceil(quantity/pack-1e-10)
 const cents=Math.round(units*Math.round(price*100)+1e-9)
 return cents<=1000000 ? cents : null
}

// A line total only describes the quantity it was quoted for.
// A separate namespace keeps older unscoped values available for review only.
export const quantityPriceId = (id: string,qty:number|string) =>
 'qty2:'+id+':'+(typeof qty==='number'?'n'+qty.toFixed(7):'s'+qty.trim())
