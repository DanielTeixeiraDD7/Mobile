import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' })
after(() => server.close())
const { priceEstimate, estimateTotal, quantityPriceId } = await server.ssrLoadModule('/src/shopping.ts')
const { parseCatalog, catalogQuote, isCurrent } = await server.ssrLoadModule('/src/store-prices.ts')

const potato = {store:'continente',id:'Batata|g',cents:399,pack:3000,label:'Batata 3 kg',url:'https://www.continente.pt/',observedOn:'2026-12-18',until:'2026-12-25',scope:'online',format:'pack'}
const loose = {...potato,store:'intermarche',cents:129,pack:1000,format:'kg',url:'https://intermarche.pt/'}
const coupon = {...potato,store:'lidl',cents:149,pack:1500,url:'https://www.lidl.pt/',scope:'nacional',until:'2026-12-31',offer:{from:'2026-12-26',through:'2026-12-31',terms:'Com cartão',condition:'card'}}
const catalog = refs => parseCatalog({version:1,references:refs})

test('pack totals round up; rates and cent rounding', () => {
 assert.equal(priceEstimate(450,3.99,3000),399)
 assert.equal(priceEstimate(3001,3.99,3000),798)
 assert.equal(priceEstimate(.45,1.29,null),58)
 assert.equal(priceEstimate(1.5,2.50,null),375)
 assert.equal(priceEstimate(1,0,1),0)
 for(const args of [[0,2,1],[-1,2,null],[1,-1,1],[1,1,0],[1,NaN,null],[10000000,100,1]]) assert.equal(priceEstimate(...args),null)
})
test('actual payments are independent from estimates and unpriced rows', () => {
 assert.deepEqual(estimateTotal([
  {checked:true,paid:249,estimate:200},
  {checked:false,paid:500,estimate:300},
  {checked:true,paid:null,estimate:100},
  {checked:false,paid:null,estimate:null}
 ], 1000), {paid:249,projected:649,unpriced:1,missingPaid:1,remaining:351})
 assert.equal(estimateTotal([{checked:true,paid:0,estimate:500}],100).projected,0)
})
test('quantity-scoped prices are distinct', () => {
 assert.notEqual(quantityPriceId('estimate:Batata|g',450),quantityPriceId('estimate:Batata|g',900))
 assert.notEqual(quantityPriceId('x',2),quantityPriceId('x','2'))
 assert.equal(quantityPriceId('x',' 2 un. '),quantityPriceId('x','2 un.'))
})
test('catalog rejects invalid schema, dates, units and sources', () => {
 assert.deepEqual(parseCatalog({version:2,references:[potato]}),[])
 assert.equal(catalog([potato,{...potato,url:'https://www.continente.pt.example.org'},{...potato,url:'http://www.continente.pt'},{...potato,cents:-1},{...potato,observedOn:'2026-02-31'},{...potato,scope:'nacional'},{...potato,format:'kg'}]).length,1)
})
test('catalog uses inclusive expiry and condition dates; card offer excluded', () => {
 const refs=catalog([potato,loose,coupon])
 assert.equal(refs.length,3)
 assert.equal(isCurrent(potato,'2026-12-25'),true)
 assert.equal(isCurrent(potato,'2026-12-26'),false)
 assert.equal(isCurrent(coupon,'2026-12-25'),false)
 assert.equal(isCurrent(coupon,'2026-12-26'),true)
 assert.equal(catalogQuote(refs,'lidl','Batata|g',450,'2026-12-26'),null)
 assert.equal(catalogQuote(refs,'continente','Batata|g',450,'2026-12-25').total,399)
 assert.equal(catalogQuote(refs,'intermarche','Batata|g',450,'2026-12-25').total,58)
 assert.equal(catalogQuote(refs,'continente','Batata|g','450','2026-12-25'),null)
})
test('committed feed entries all satisfy schema; mirror matches',async()=>{
 const feed=await readFile(new URL('../public/weekly-prices.json',import.meta.url))
 const published=await readFile(new URL('../../mesa-a-dois/weekly-prices.json',import.meta.url))
 const raw=JSON.parse(feed)
 assert.deepEqual(feed,published)
 assert.equal(raw.version,1)
 assert.equal(parseCatalog(raw).length,raw.references.length)
})
