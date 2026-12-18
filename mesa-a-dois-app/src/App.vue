<script setup lang="ts">
import {computed,ref,watch,onMounted,onUnmounted} from 'vue'
import {rec} from './recipes'
import {estimateTotal,priceEstimate,quantityPriceId} from './shopping'
import {stores,catalogQuote,fetchCatalog,isCurrent,type StoreId,type Reference} from './store-prices'
import {createClient} from '@supabase/supabase-js'
type Key=keyof typeof rec
type Slot='lunch'|'dinner'
type Tab='plan'|'shop'|'prep'|'out'|'tastes'
type Meal={recipe:Key;title:string;servings:number}
type Entry=Record<string,any>
const MESA_URL=import.meta.env.VITE_MESA_URL
const API=MESA_URL+'/functions/v1/mesa-account'
const PK=import.meta.env.VITE_MESA_KEY
const mesaAuth=createClient(MESA_URL,PK,{
 auth:{storageKey:'mesa-a-dois:account:v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}
})
const hash=new URLSearchParams(location.hash.slice(1))
const invitation=hash.get('invite')||''
const mode=ref<'login'|'setup'|'reset'|'saved'>(invitation?'setup':'login')
const email=ref(''),password=ref(''),repeat=ref(''),recovery=ref(''),newKey=ref(''),copied=ref(false)
const seat=ref(''),names=ref<Record<string,string>>({a:'Perfil 1',b:'Perfil 2'}),entries=ref<Entry>({})
const sessionReady=ref(false),signingIn=ref(false)
const busy=ref(false), loading=ref(false), connected=ref(false), error=ref(''), toast=ref(''), tab=ref<Tab>('plan'), modal=ref(false)
const words=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'], days=['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo']
const slots=[['lunch','Almoço'],['dinner','Jantar']] as const
const tabs:[Tab,string,string][]=[['plan','Semana','▦'],['shop','Compras','◫'],['prep','Preparar','◷'],['out','Saídas','✦'],['tastes','Gostos','♡']]
const nominal=(x:number)=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(x/100)
const dec=(x:number)=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:2}).format(x)
const cash=(x:number|string|null)=>Math.round(Number(x||0)*100)
const date=(s:string)=>new Date(s+'T12:00Z')
const iso=(d:Date)=>d.toISOString().slice(0,10)
function add(s:string,n:number){const d=date(s);d.setUTCDate(d.getUTCDate()+n);return iso(d)}
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const monday=(s:string)=>add(s,-((date(s).getUTCDay()+6)%7))
const fmt=(s:string,opts:Intl.DateTimeFormatOptions={day:'numeric',month:'short'})=>new Intl.DateTimeFormat('pt-PT',{...opts,timeZone:'UTC'}).format(date(s))
const nowDay=today(),week=ref(monday(nowDay)), selected=ref((date(nowDay).getUTCDay()+6)%7)
const cook=ref(add(week.value,-1))
let requestId=0,timer:number,clearTimer:number
if(hash.has('invite')||hash.has('code'))history.replaceState(null,'',location.pathname+location.search)
try{localStorage.removeItem('mesa-a-dois:access:v2');localStorage.removeItem('mesa-a-dois:budget-auth:v1')}catch{}
function note(s:string){toast.value=s;clearTimeout(clearTimer);clearTimer=window.setTimeout(()=>toast.value='',4400)}
async function rpc(operation:string,payload:Entry={},w=week.value){
 const {data,error:sessionError}=await mesaAuth.auth.getSession()
 if(sessionError)throw sessionError
 if(!data.session){resetView();throw Error('Entra na tua conta Mesa a Dois.')}
 const rsp=await fetch(API,{method:'POST',headers:{apikey:PK,Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({operation,week_start:w,payload})})
 const v=await rsp.json().catch(()=>({}))
 if(rsp.status===401||rsp.status===403){resetView();error.value=v.error||'Esta conta não tem acesso.';void mesaAuth.auth.signOut({scope:'local'})}
 if(!rsp.ok||v.error)throw Error(v.error||'Não foi possível comunicar com o servidor.')
 return v
}
async function reload(force=false){
 if(!sessionReady.value || !force&&(busy.value||modal.value||document.hidden||document.activeElement?.matches('input,textarea,select')))return
 const target=week.value,n=++requestId
 if(!seat.value||force)loading.value=true
 try{
  const v=await rpc('read',{},target)
  if(n!==requestId||week.value!==target)return
  if(!force&&(busy.value||modal.value||document.activeElement?.matches('input,textarea,select')))return
  const updateForm=JSON.stringify(entries.value)!==JSON.stringify(v.entries)||!seat.value
  seat.value=v.seat;names.value=v.names;entries.value=v.entries;connected.value=true;error.value=''
  if(updateForm)fillForms()
 }catch(ex){
  if(n!==requestId)return
  connected.value=false
  if(!seat.value)error.value=(ex as Error).message
 }finally{if(n===requestId)loading.value=false}
}
function resetView(){
 requestId++;seat.value='';entries.value={};sessionReady.value=false;connected.value=false;loading.value=false;modal.value=false;tab.value='plan';closePrice();closeStorePrice();fillForms()
}
async function access(){
 if(signingIn.value)return
 if(sessionReady.value){await reload(true);return}
 signingIn.value=true;error.value=''
 try{
  const result=await mesaAuth.auth.signInWithPassword({email:email.value.trim(),password:password.value})
  if(result.error||!result.data.session){
   error.value=result.error?.status===429?'Demasiadas tentativas. Tenta novamente mais tarde.':result.error?.status===400?'Confirma o e-mail e a palavra-passe da Mesa a Dois.':'Não foi possível entrar na Mesa a Dois. Tenta novamente.'
   return
  }
  sessionReady.value=true
  await reload(true)
 }catch{error.value='Não foi possível entrar na Mesa a Dois. Tenta novamente.'}
 finally{password.value='';signingIn.value=false}
}
const keyHex=(data:Uint8Array)=>Array.from(data,x=>x.toString(16).padStart(2,'0')).join('')
async function saveAccount(){
 if(signingIn.value)return
 const action=mode.value
 if(action!=='setup'&&action!=='reset')return
 if(password.value!==repeat.value){error.value='As palavras-passe não coincidem.';return}
 if(new TextEncoder().encode(password.value).length>72){error.value='A palavra-passe é demasiado longa. Usa até 72 bytes.';return}
 const proof=action==='setup'?invitation:recovery.value.trim().replace(/[\s-]/g,'').toLowerCase()
 if(!/^[a-f0-9]{64}$/.test(proof)){error.value='Confirma a chave de recuperação ou volta a abrir o convite.';return}
 signingIn.value=true;error.value=''
 try{
  // Keep the candidate in memory across retries, never in the browser's persistent storage.
  if(!newKey.value)newKey.value=keyHex(crypto.getRandomValues(new Uint8Array(32)))
  const digest=keyHex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(newKey.value))))
  const response=await fetch(API,{method:'POST',headers:{apikey:PK,'Content-Type':'application/json'},cache:'no-store',
   body:JSON.stringify({operation:action,proof,email:action==='setup'?email.value.trim():undefined,password:password.value,recovery_hash:digest})})
  const result=await response.json().catch(()=>({}))
  if(!response.ok||!result.ok){error.value=result.error||'Não foi possível terminar. Mantém a página aberta e tenta novamente.';return}
  try{await mesaAuth.auth.signOut({scope:'local'})}catch{}
  resetView();password.value='';repeat.value='';recovery.value='';copied.value=false;mode.value='saved'
 }catch{error.value='Sem ligação. Mantém a página aberta e tenta novamente.'}
 finally{signingIn.value=false}
}
function switchMode(next:'login'|'reset'){
 mode.value=next;error.value='';password.value='';repeat.value='';recovery.value='';newKey.value='';copied.value=false
}
async function copyRecovery(){
 try{await navigator.clipboard.writeText(newKey.value);copied.value=true}catch{copied.value=false}
}
async function logout(){
 resetView();password.value='';email.value='';error.value=''
 try{await mesaAuth.auth.signOut({scope:'local'})}catch{}
}
async function write(payload:Entry,s='Guardado.'){
 if(busy.value)return false
 busy.value=true
 try{await rpc('write',payload);if(s)note(s);await reload(true);return true}catch(ex){note((ex as Error).message);return false}finally{busy.value=false}
}
function move(w:string){
 if(busy.value)return
 closePrice();closeStorePrice()
 week.value=w;selected.value=w===monday(nowDay)?(date(nowDay).getUTCDay()+6)%7:0
 cook.value=add(w,-1);entries.value={};fillForms();void reload(true)
}
const interval=computed(()=>fmt(week.value)+' – '+fmt(add(week.value,6)))
const menu=computed(()=>days.flatMap((_,i)=>slots.flatMap(([slot,label])=>{
 const m=entries.value['meal:'+i+':'+slot] as Meal|undefined
 return m&&rec[m.recipe]?[{...m,day:i,slot,label,date:add(week.value,i)}]:[]
})))
const mealAt=(i:number,slot:Slot)=>menu.value.find(x=>x.day===i&&x.slot===slot)
const hourNow=()=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',hour:'numeric',hourCycle:'h23'}).format(new Date()))
const focusSlot=computed<Slot>(()=>add(week.value,selected.value)===nowDay&&hourNow()>=14?'dinner':'lunch')
const focusMeal=computed(()=>mealAt(selected.value,focusSlot.value)||mealAt(selected.value,focusSlot.value==='dinner'?'lunch':'dinner'))
const label=(m:Meal)=>m.title||rec[m.recipe][0]
const budget=computed(()=>entries.value.budget||{courses:6500,rest:0})
const outing=computed(()=>entries.value.outing||{name:'',estimate:0,paid:0,date:''})
const budgets=ref({courses:65,rest:0}), outingForm=ref({name:'',date:'',estimate:0,paid:0}),tastes=ref({likes:'',avoids:''})
function fillForms(){const b=budget.value,o=outing.value;budgets.value={courses:b.courses/100,rest:b.rest/100};outingForm.value={name:o.name,date:o.date,estimate:o.estimate/100,paid:o.paid/100};tastes.value={likes:'',avoids:'',...entries.value['taste:'+seat.value]}}
const cart=computed(()=>{
 const map=new Map<string,{id:string;name:string;qty:number|string;unit:string;custom:boolean}>()
 for(const m of menu.value)for(const [name,q,unit] of rec[m.recipe][1]){
  const id=name+'|'+unit, row=map.get(id)||{id,name,qty:0,unit,custom:false};row.qty=Number(row.qty)+q*m.servings/2;map.set(id,row)
 }
 for(const [k,v] of Object.entries(entries.value))if(k.startsWith('extra:')&&v)map.set(k.slice(6),{id:k.slice(6),name:v.name,qty:v.qty,unit:'',custom:true})
 return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt'))
})
const item=(id:string)=>entries.value['shop:'+id]||{checked:false,cents:null}
const quoteId=(id:string)=>'estimate:'+id
type CartLine=(typeof cart.value)[number]
const quoteKey=(x:CartLine)=>quantityPriceId(quoteId(x.id),x.qty)
const quote=(x:CartLine):number|null=>item(quoteKey(x)).cents
function olderPrice(id:string):boolean{
 return item(id).cents!==null||Object.keys(entries.value).some(k=>k.startsWith('shop:qty2:'+id+':')&&entries.value[k]?.cents!=null)
}
const bought=computed(()=>cart.value.filter(x=>item(x.id).checked).length)
const totals=computed(()=>estimateTotal(cart.value.map(x=>({checked:item(x.id).checked,paid:item(x.id).cents,estimate:quote(x)})),budget.value.courses))
const spent=computed(()=>totals.value.paid)
const left=computed(()=>budget.value.courses-spent.value)
const extra=ref({name:'',qty:''})
async function addExtra(){if(await write({type:'extra',id:'x-'+crypto.randomUUID(),...extra.value},'Artigo adicionado.'))extra.value={name:'',qty:''}}
async function onCheck(id:string,ev:Event){
 const check=ev.target as HTMLInputElement
 const previous=item(id).checked
 if(!await write({type:'shop',id,checked:check.checked,cents:item(id).cents},''))check.checked=previous
}
const priceRow=ref('')
const draftEstimate=ref(''),draftPaid=ref(''),estimateKey=ref('')
const priceMode=ref<'rate'|'pack'>('rate'),quantity=ref(''),unitPrice=ref(''),packSize=ref('')
const estimateResult=computed(()=>String(unitPrice.value).trim()===''?null:priceEstimate(Number(quantity.value),Number(unitPrice.value),priceMode.value==='pack'?Number(packSize.value):null))
function closePrice(){priceRow.value='';estimateKey.value=''}
function togglePrice(x:(typeof cart.value)[number]){
 if(priceRow.value===x.id){closePrice();return}
 priceRow.value=x.id;estimateKey.value=quoteKey(x)
 const p=item(x.id).cents, e=quote(x)
 draftEstimate.value=e===null?'':(e/100).toFixed(2)
 draftPaid.value=p===null?'':(p/100).toFixed(2)
 quantity.value=typeof x.qty==='number'?String(x.unit==='g'?x.qty/1000:x.qty):''
 unitPrice.value='';packSize.value='';priceMode.value='rate'
}
function savePrice(kind:'estimate'|'paid',x:CartLine){
 const id=x.id
 if(kind==='estimate'&&estimateKey.value!==quoteKey(x)){note('A quantidade mudou. Volta a abrir o preço para o confirmar.');return}
 const value=kind==='estimate'?draftEstimate.value:draftPaid.value
 const cents=value===''?null:cash(value)
 if(cents!==null&&(!Number.isSafeInteger(cents)||cents<0||cents>1000000))return
 void write(kind==='estimate'?{type:'shop',id:estimateKey.value,checked:false,cents}:{type:'shop',id,checked:item(id).checked,cents},'Preço guardado.')
}
function useEstimate(){if(estimateResult.value!==null)draftEstimate.value=(estimateResult.value/100).toFixed(2)}
async function copyShop(){
 const lines=cart.value.filter(x=>!item(x.id).checked).map(x=>{
  const e=quote(x),q=typeof x.qty==='number'?dec(x.qty):String(x.qty||'')
  return '☐ '+x.name+(q?' · '+q+(x.unit?' '+x.unit:''):'')+(e===null?'':' · '+nominal(e)+' (est.)')
 })
 if(!lines.length)return
 try{await navigator.clipboard.writeText(['Compras · '+interval.value,...lines].join('\n'));note('Lista copiada.')}
 catch{note('Não foi possível copiar a lista.')}
}
const storeView=ref<StoreId>('continente'),storeEdit=ref(''),storeDraft=ref(''),storeEditKey=ref('')
const publicPrices=ref<Reference[]>([]),priceDay=ref(today()),publicPriceStatus=ref<'loading'|'ready'|'error'>('loading')
const currentPublic=computed(()=>publicPrices.value.filter(r=>isCurrent(r,priceDay.value)))
const lastPublicDate=computed(()=>currentPublic.value.map(r=>r.observedOn).sort().at(-1))
const publicStoreCount=computed(()=>new Set(currentPublic.value.map(r=>r.store)).size)
async function refreshPublicPrices(){
 priceDay.value=today()
 try{publicPrices.value=await fetchCatalog();publicPriceStatus.value='ready'}
 catch{publicPrices.value=[];publicPriceStatus.value='error'}
}
const currentStore=computed(()=>stores.find(x=>x.id===storeView.value)!)
const pending=computed(()=>cart.value.filter(x=>!item(x.id).checked))
const storeKey=(store:StoreId,id:string)=>'store:'+store+':'+id
const scopedStoreKey=(store:StoreId,x:CartLine)=>quantityPriceId(storeKey(store,x.id),x.qty)
function readStoreQuote(store:StoreId,x:CartLine){
 const base=storeKey(store,x.id)
 const personal=item(scopedStoreKey(store,x)).cents as number|null
 const ref=catalogQuote(publicPrices.value,store,x.id,x.qty,priceDay.value)
 return {manual:personal,catalog:ref,total:personal??ref?.total??null,review:personal===null&&olderPrice(base),legacy:item(base).cents as number|null}
}
const comparisons=computed(()=>stores.map(store=>{
 const quotes=pending.value.map(x=>readStoreQuote(store.id,x)).filter(x=>x.total!==null)
 return {...store,coverage:quotes.length,total:quotes.reduce((sum,x)=>sum+x.total!,0)}
}))
const completeMinimum=computed(()=>{
 const complete=comparisons.value.filter(x=>pending.value.length>0&&x.coverage===pending.value.length)
 return complete.length<2?null:Math.min(...complete.map(x=>x.total))
})
const storeRows=computed(()=>pending.value.map(x=>({...x,...readStoreQuote(storeView.value,x)})))
function closeStorePrice(){storeEdit.value='';storeDraft.value='';storeEditKey.value=''}
function changeStore(id:StoreId){storeView.value=id;closeStorePrice()}
function editStorePrice(x:CartLine,amount:number|null){
 storeEdit.value=x.id;storeEditKey.value=scopedStoreKey(storeView.value,x);storeDraft.value=amount===null?'':(amount/100).toFixed(2)
}
async function saveStorePrice(x:CartLine){
 const id=x.id,key=scopedStoreKey(storeView.value,x)
 if(key!==storeEditKey.value){note('A quantidade mudou. Volta a abrir o preço para o confirmar.');return}
 const cents=storeDraft.value===''?null:cash(storeDraft.value)
 if(cents!==null&&(!Number.isSafeInteger(cents)||cents<0||cents>1000000))return
 if(await write({type:'shop',id:key,checked:false,cents},'Preço da loja guardado.')&&storeEdit.value===id)closeStorePrice()
}
function useStoreQuote(x:CartLine,cents:number){
 if(cents<0||cents>1000000||!Number.isSafeInteger(cents))return
 void write({type:'shop',id:quoteKey(x),checked:false,cents},'Estimativa atualizada.')
}
const edit=ref({day:0,slot:'lunch' as Slot,recipe:'coxa' as Key,title:'',servings:2})
function changeMeal(i:number,slot:Slot){const m=mealAt(i,slot);edit.value={day:i,slot,recipe:m?.recipe||'coxa',title:m?.title||'',servings:m?.servings||2};modal.value=true}
async function saveMeal(clear=false){if(await write({type:'meal',...edit.value,clear},clear?'Refeição retirada.':'Refeição guardada.'))modal.value=false}
const fold=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim()
const split=(s:string)=>s.split(/[,;\n]+/).map(fold).filter(x=>x.length>1)
const prefs=computed(()=>Object.values(entries.value).filter(x=>x&&typeof x.likes==='string'&&typeof x.avoids==='string'))
const pool=computed(()=>{
 const likes=prefs.value.flatMap(x=>split(x.likes)),avoids=prefs.value.flatMap(x=>split(x.avoids))
 const score=(r:Key)=>{const txt=fold(rec[r][0]+' '+rec[r][1].map(x=>x[0]).join(' '));return avoids.some(x=>txt.includes(x))?-100:likes.filter(x=>txt.includes(x)).length}
 return (Object.keys(rec) as Key[]).filter(r=>r!=='custom'&&r!=='restos'&&score(r)>=0).sort((a,b)=>score(b)-score(a))
})
async function seed(){
 if(busy.value)return
 if(!pool.value.length){note('Não encontrei pratos que respeitem os ingredientes a evitar.');return}
 busy.value=true;let done=0
 try{
  for(const [day] of days.entries())for(const [slot] of slots){
   if(mealAt(day,slot))continue
   const choices=pool.value,ix=(day*3+(slot==='dinner'?1:0))%choices.length
   await rpc('write',{type:'meal',day,slot,recipe:choices[ix],title:'',servings:2,seed:true});done++
  }
  note(done?'Sugestões adicionadas aos espaços vazios.':'A semana já está preenchida.')
 }catch(ex){note((ex as Error).message)}finally{await reload(true);busy.value=false}
}
function storage(m:Meal & {date:string}){
 const r=rec[m.recipe],d=Math.round((date(m.date).getTime()-date(cook.value||add(week.value,-1)).getTime())/86400000)
 if(d<0)return {tag:'Antes da preparação',hint:'Escolhe uma data de preparação anterior à refeição.',warm:false}
 if(r[3]==='fresh')return {tag:'Fazer na hora',hint:'Acabado de fazer fica melhor.',warm:false}
 if(r[3]==='check')return {tag:'Confirmar conservação',hint:'Confirma a data e os ingredientes antes de guardar ou reaquecer.',warm:true}
 const max=r[3]==='rice'?1:2
 if(d>max)return {tag:'Congelar',hint:'Congela por doses após arrefecer. Passa a dose para o frigorífico na véspera.',warm:true}
 return {tag:'Frigorífico',hint:r[3]==='rice'?'Até 24 h para o arroz. Se passar disso, congela.':'Até 48 h. Se o prazo terminar antes da refeição, congela.',warm:false}
}
const voteLabel=(n:number)=>n===1?'Todas as semanas':n===2?'De 2 em 2 semanas':'Ainda sem voto'
const consensus=computed(()=>entries.value['vote:a']&&entries.value['vote:a']===entries.value['vote:b']?entries.value['vote:a']:0)
function nav(t:Tab){tab.value=t;window.scrollTo({top:0,behavior:'smooth'})}
const {data:{subscription}}=mesaAuth.auth.onAuthStateChange(event=>{
 if(event==='SIGNED_OUT')resetView()
})
onMounted(async()=>{
 void refreshPublicPrices()
 timer=window.setInterval(()=>{priceDay.value=today();void reload()},12000)
 window.addEventListener('focus',onFocus)
 if(mode.value==='setup')return
 loading.value=true
 try{
  const {data,error:sessionError}=await mesaAuth.auth.getSession()
  if(sessionError)throw sessionError
  sessionReady.value=!!data.session
  if(sessionReady.value)await reload(true)
 }catch{error.value='Não foi possível verificar a sessão. Tenta entrar novamente.'}
 finally{loading.value=false}
})
onUnmounted(()=>{subscription.unsubscribe();clearInterval(timer);window.removeEventListener('focus',onFocus)})
function onFocus(){void refreshPublicPrices();void reload()}
</script>
<template>
<div class="frame">
 <header class="topbar"><a class="wordmark" href="./"><span class="logo">◑</span><span>Mesa<span class="accent-text">.</span> a Dois</span></a><div class="topright"><span class="sync" v-if="seat"><i :class="{offline:!connected}"></i>{{ connected?'Em sincronia':'Sem ligação' }}</span><button v-if="seat" class="avatar" @click="logout" title="Sair deste dispositivo" aria-label="Sair deste dispositivo">{{ names[seat]?.[0] }}</button></div></header>
 <main v-if="!seat" class="unlock">
  <div class="unlock-graphic"><span>◑</span><i></i><i></i></div><div class="eyebrow">O VOSSO ESPAÇO A DOIS</div>
  <h1>{{mode==='setup'?'Cria a tua conta':mode==='reset'?'Recupera a tua conta':mode==='saved'?'Guarda a tua chave':'À mesa, juntos.'}}</h1>
  <p v-if="mode==='login'">Escolham os pratos da semana, preparem as compras e decidam quando sair.</p>
  <p v-else-if="mode==='setup'">Este convite só pode ser usado uma vez. Escolhe uma palavra-passe só para a Mesa a Dois.</p>
  <p v-else-if="mode==='reset'">Usa a chave que guardaste ao criar a conta. Não precisas da palavra-passe do Budget.</p>
  <div v-if="mode==='saved'">
   <p>Guarda esta chave no teu gestor de palavras-passe ou num local seguro. É necessária se te esqueceres da palavra-passe. Não a partilhes.</p>
   <label>Chave de recuperação<input readonly :value="newKey" @focus="($event.target as HTMLInputElement).select()"></label>
   <div class="action-row"><button type="button" class="soft" @click="copyRecovery">{{copied?'Copiada':'Copiar chave'}}</button><button type="button" class="primary" @click="switchMode('login')">Já guardei a chave</button></div>
  </div>
  <form v-else-if="!loading&&!signingIn" @submit.prevent="mode==='login'?access():saveAccount()">
   <template v-if="mode!=='login'||!sessionReady">
    <label v-if="mode!=='reset'">E-mail<input type="email" v-model="email" placeholder="O teu e-mail" required maxlength="254" autocomplete="username"></label>
    <label v-if="mode==='reset'">Chave de recuperação<input v-model="recovery" required maxlength="90" autocomplete="off" spellcheck="false"></label>
    <label>{{mode==='login'?'Palavra-passe':'Nova palavra-passe'}}<input type="password" v-model="password" placeholder="A tua palavra-passe" required :minlength="mode==='login'?undefined:12" maxlength="72" :autocomplete="mode==='login'?'current-password':'new-password'"></label>
    <label v-if="mode!=='login'">Confirmar palavra-passe<input type="password" v-model="repeat" required minlength="12" maxlength="72" autocomplete="new-password"></label>
    <small v-if="mode!=='login'">Usa pelo menos 12 caracteres.</small>
   </template>
   <button class="primary">{{mode==='setup'?'Criar conta':mode==='reset'?'Guardar nova palavra-passe':sessionReady?'Tentar novamente':'Entrar'}}</button>
   <button v-if="mode==='login'&&!sessionReady" type="button" class="soft" @click="switchMode('reset')">Esqueci-me da palavra-passe</button>
   <button v-if="mode==='reset'" type="button" class="soft" @click="switchMode('login')">Voltar</button>
  </form>
  <p v-else>A ligar à vossa mesa…</p>
  <p v-if="error" class="error" role="alert">{{error}}</p>
  <small v-if="mode==='login'">Usa a tua conta Mesa a Dois. É independente do Budget.</small>
 </main>
 <main v-else>
  <div class="intro"><div><div class="eyebrow">PLANEAMENTO PARTILHADO</div><h1>{{ {plan:'A nossa semana',shop:'Compras',prep:'Preparação',out:'À mesa, fora',tastes:'Os nossos gostos'}[tab] }}</h1></div><div class="date-switch"><button @click="move(add(week,-7))" aria-label="Semana anterior">‹</button><button @click="move(monday(today()))" title="Voltar a esta semana">{{interval}}</button><button @click="move(add(week,7))" aria-label="Semana seguinte">›</button></div></div>
  <nav class="tabs" aria-label="Secções"><button v-for="[id,l,icon] in tabs" :key="id" :aria-pressed="tab===id" @click="nav(id)"><span aria-hidden="true">{{icon}}</span>{{l}}</button></nav>
  <section v-if="tab==='plan'" class="flow">
   <div class="weekday" aria-label="Dia selecionado"><button v-for="(w,i) in words" :key="w" :aria-pressed="selected===i" @click="selected=i"><span>{{w}}</span><strong>{{fmt(add(week,i),{day:'numeric'})}}</strong><i :class="{filled:mealAt(i,'lunch')||mealAt(i,'dinner')}"></i></button></div>
   <div class="feature"><div class="feature-text"><span class="eyebrow">{{days[selected]}} · {{focusMeal?.label || (focusSlot==='lunch'?'Almoço':'Jantar')}}</span><h2>{{focusMeal?label(focusMeal):'O que vamos comer?'}}</h2><p v-if="focusMeal">{{focusMeal.servings}} doses · {{storage(focusMeal).tag}}<span v-if="focusMeal.recipe!=='custom'">, se cozinhares {{fmt(cook || add(week,-1))}}</span></p><p v-else>Escolham um prato para começar.</p><button class="light" @click="changeMeal(selected,focusMeal?.slot||focusSlot)">{{focusMeal?'Editar refeição':'Escolher prato'}}<span aria-hidden="true">+</span></button></div><svg class="artwork" viewBox="0 0 280 230" aria-hidden="true"><defs><linearGradient id="plate"><stop stop-color="#f8f6e8"/><stop offset="1" stop-color="#dedaf5"/></linearGradient><linearGradient id="food"><stop stop-color="#ffad8b"/><stop offset="1" stop-color="#e0807a"/></linearGradient></defs><circle cx="161" cy="111" r="117" fill="#ffffff0e"/><circle cx="161" cy="111" r="101" fill="none" stroke="#ffffff30"/><circle cx="153" cy="107" r="78" fill="url(#plate)"/><circle cx="153" cy="107" r="62" fill="none" stroke="#a29cce" stroke-width="2"/><path d="M119 69c34-20 69 4 66 34-1 24-19 42-49 37-35-6-44-44-17-71Z" fill="url(#food)"/><path d="M119 86c8 2 11 0 16-8m19 13q11 6 16-3m-45 19q8 11 19 5m10 11q12 2 16-8" fill="none" stroke="#923e52" stroke-width="3" stroke-linecap="round"/><g fill="#4a8d75"><ellipse cx="176" cy="131" rx="8" ry="19" transform="rotate(43 176 131)"/><ellipse cx="194" cy="118" rx="7" ry="15" transform="rotate(67 194 118)"/><ellipse cx="139" cy="62" rx="7" ry="17" transform="rotate(-55 139 62)"/></g><circle cx="190" cy="154" r="7" fill="#fabc62"/><circle cx="107" cy="111" r="8" fill="#fabc62"/><path d="M54 45v56m-8-56v26q0 12 8 12t8-12V45m149-2q-9 13-9 39h9m0-39v77" stroke="#c9d1ff" stroke-width="3" fill="none" stroke-linecap="round"/><path d="m232 136 5 10 10 5-10 5-5 10-5-10-10-5 10-5Z" fill="#ffcd9c"/></svg></div>
   <div class="snapshot"><div><span class="eyebrow">Compras</span><strong>{{nominal(spent)}} <small>de {{nominal(budget.courses)}}</small></strong></div><div><span class="eyebrow">Disponível</span><strong :class="{danger:left<0}">{{nominal(left)}}</strong></div><div><span class="eyebrow">Planeados</span><strong>{{menu.length}} <small>de 14</small></strong></div></div>
   <div class="section-head"><div><div class="eyebrow">SEG A DOM</div><h2>A ementa completa</h2></div><button class="soft" :disabled="busy" @click="seed">✧ Sugerir menus</button></div>
   <div class="plan-list"><article v-for="(d,i) in days" :key="d" class="day-row" :class="{selected:i===selected}"><div class="date-tag"><strong>{{fmt(add(week,i),{day:'numeric'})}}</strong><span>{{words[i]}}</span></div><button v-for="[slot,title] in slots" :key="slot" class="meal-button" @click="changeMeal(i,slot)"><span>{{title}}</span><strong v-if="mealAt(i,slot)">{{label(mealAt(i,slot)!)}}</strong><strong v-else class="empty">+ Adicionar</strong></button></article></div>
  </section>
  <section v-if="tab==='shop'" class="flow">
   <div class="section-head"><div><div class="eyebrow">À MEDIDA DA EMENTA</div><h2>Lista de compras</h2></div><span class="pill">{{bought}}/{{cart.length}} comprados</span></div>
   <div class="card basket-summary" aria-live="polite">
    <div class="eyebrow">ORÇAMENTO DE COMPRAS · {{nominal(budget.courses)}}</div>
    <div class="basket-money"><div><span>{{totals.unpriced?'Previsão parcial':'Previsão da semana'}}</span><strong>{{nominal(totals.projected)}}</strong></div><div><span>Pago registado</span><strong>{{nominal(totals.paid)}}</strong></div></div>
    <div class="basket-bottom"><strong v-if="totals.remaining<0" class="danger">{{nominal(-totals.remaining)}} acima do orçamento</strong><strong v-else-if="!totals.unpriced">{{nominal(totals.remaining)}} de margem prevista</strong><strong v-else>{{nominal(totals.remaining)}} de margem antes dos preços em falta</strong>
    <small v-if="totals.unpriced">{{totals.unpriced}} sem preço</small></div>
    <p v-if="totals.missingPaid" class="basket-note">{{totals.missingPaid}} artigo(s) marcado(s) como comprado(s) sem preço pago.</p>
   </div>
   <div class="card basket-list">
    <div class="basket-top"><p class="muted">Os preços que indicarem ficam partilhados. Não são preços em tempo real.</p><button class="soft" type="button" @click="copyShop" :disabled="bought===cart.length">Copiar por comprar</button></div>
    <div v-if="!cart.length" class="empty">Adiciona um prato à ementa ou um artigo aqui.</div>
    <article v-for="x in cart" :key="x.id" class="basket-row">
     <div class="shopline">
      <input type="checkbox" :aria-label="'Comprado: '+x.name" :checked="item(x.id).checked" :disabled="busy" @change="onCheck(x.id,$event)">
      <span>{{x.name}}<small>{{typeof x.qty==='number'?dec(x.qty):x.qty}} {{x.unit}}</small></span>
      <button type="button" class="basket-price" :aria-expanded="priceRow===x.id" :aria-label="'Preço: '+x.name" @click="togglePrice(x)">
       <strong>{{item(x.id).checked&&item(x.id).cents!==null?nominal(item(x.id).cents):quote(x)!==null?nominal(quote(x)!):'+ Preço'}}</strong>
       <small v-if="item(x.id).checked&&item(x.id).cents!==null">Pago</small><small v-else-if="quote(x)!==null">Estimado</small>
      </button>
      <button v-if="x.custom" class="icon" :disabled="busy" @click="write({type:'extra',id:x.id,clear:true})" :aria-label="'Remover '+x.name">×</button>
     </div>
     <div v-if="priceRow===x.id" class="basket-editor">
      <p class="muted">Indica o preço total da quantidade a comprar. A estimativa só conta para esta quantidade.</p>
      <small v-if="quote(x)===null&&olderPrice(quoteId(x.id))" class="store-source">Confirma a estimativa para esta quantidade<span v-if="item(quoteId(x.id)).cents!==null"> (valor anterior: {{nominal(item(quoteId(x.id)).cents)}})</span>.</small>
      <form class="basket-priceform" @submit.prevent="savePrice('estimate',x)"><label>Estimativa (€)<input type="number" step=".01" min="0" max="10000" inputmode="decimal" v-model="draftEstimate" placeholder="Sem preço"></label><button class="soft" :disabled="busy">Guardar estimativa</button></form>
      <details class="basket-calc"><summary>Calcular por kg, unidade ou embalagem</summary>
       <p class="muted">Usa a mesma unidade para a quantidade e a embalagem. Ex.: 0,45 kg de batatas ou 8 asas.</p>
       <div class="two"><label>Quantidade necessária<input type="number" min=".001" step="any" inputmode="decimal" v-model="quantity"></label><label>Tipo de preço<select v-model="priceMode"><option value="rate">Por kg / unidade</option><option value="pack">Por embalagem</option></select></label>
       <label>Preço (€)<input type="number" min="0" max="10000" step=".01" inputmode="decimal" v-model="unitPrice"></label><label v-if="priceMode==='pack'">Quantidade por embalagem<input type="number" min=".001" step="any" inputmode="decimal" v-model="packSize"></label></div>
       <button class="soft" type="button" :disabled="estimateResult===null" @click="useEstimate">{{estimateResult===null?'Usar cálculo':'Usar '+nominal(estimateResult)}}</button>
      </details>
      <form class="basket-priceform" @submit.prevent="savePrice('paid',x)"><label>Total pago (€)<input type="number" step=".01" min="0" max="10000" inputmode="decimal" v-model="draftPaid" placeholder="Sem preço"></label><button class="soft" :disabled="busy">Guardar total pago</button></form>
      <small>O valor pago entra nas contas quando marcas o artigo como comprado.</small>
     </div>
    </article>
   </div>
   <details class="card compare-card">
    <summary>Comparar supermercados</summary>
    <p class="muted">Compara os artigos por comprar, para as mesmas quantidades. Os preços guardados por vocês ficam partilhados nesta semana. Não alteram a previsão sem escolherem um preço.</p>
    <p class="muted" v-if="lastPublicDate">Último levantamento: {{fmt(lastPublicDate)}} · {{currentPublic.length}} referências em {{publicStoreCount}} {{publicStoreCount===1?'supermercado':'supermercados'}}.</p>
    <p class="muted" v-else-if="publicPriceStatus==='ready'">Ainda sem referências públicas válidas.</p>
    <p class="muted" v-else-if="publicPriceStatus==='error'">Não foi possível carregar o levantamento. Os preços guardados continuam disponíveis.</p>
    <div class="store-tabs" aria-label="Supermercados">
     <button v-for="store in comparisons" :key="store.id" :aria-pressed="storeView===store.id" type="button" class="store-tab" @click="changeStore(store.id)">
      <strong>{{store.name}}</strong><span>{{store.coverage ? nominal(store.total) : 'Sem preços'}}</span>
      <small>{{store.coverage}}/{{pending.length}} com preço<span v-if="completeMinimum!==null&&store.coverage===pending.length&&store.total===completeMinimum"> · Menor total</span></small>
     </button>
    </div>
    <p class="muted">Só comparamos totais quando há preço para todos os artigos por comprar. Referências online indicativas, sem confirmar stock ou preço da loja.</p>
    <div class="store-top"><strong>{{currentStore.name}}</strong><a :href="currentStore.url" target="_blank" rel="noopener noreferrer">Abrir site ↗</a></div>
    <p v-if="!pending.length" class="empty">Não há artigos por comprar.</p>
    <article v-for="x in storeRows" :key="x.id" class="store-row">
     <div class="store-line">
      <div><strong>{{x.name}}</strong><small>{{typeof x.qty==='number'?dec(x.qty):x.qty}} {{x.unit}}</small></div>
      <button class="basket-price" type="button" :disabled="busy" :aria-label="'Preço em '+currentStore.name+': '+x.name" @click="storeEdit===x.id ? closeStorePrice() : editStorePrice(x,x.manual)">{{x.total===null?'+ Preço':nominal(x.total)}}</button>
     </div>
     <small v-if="x.manual===null&&x.catalog" class="store-source"><a :href="x.catalog.url" target="_blank" rel="noopener noreferrer">{{x.catalog.label}} · {{nominal(x.catalog.cents)}}/{{x.catalog.format==='kg'?'kg':'emb.'}}</a> · {{x.catalog.scope==='online'?'Preço online':'Promoção nacional'}} · Visto em {{fmt(x.catalog.observedOn)}}<span v-if="x.catalog.offer"> · {{x.catalog.offer.terms}} ({{fmt(x.catalog.offer.from)}} a {{fmt(x.catalog.offer.through)}})</span></small>
     <small v-else-if="x.manual!==null" class="store-source">Preço indicado por vocês</small>
     <small v-for="offer in currentPublic.filter(r=>r.store===storeView&&r.id===x.id&&r.offer&&r.offer.condition!=='none')" :key="offer.url+offer.offer?.condition" class="store-source"><a :href="offer.url" target="_blank" rel="noopener noreferrer">{{offer.label}} · {{nominal(offer.cents)}}/{{offer.format==='kg'?'kg':'emb.'}}</a> · {{offer.offer?.terms}} · Até {{fmt(offer.offer!.through)}} (não incluído no total)</small>
     <small v-if="x.review" class="store-source">Preço a confirmar para esta quantidade<span v-if="x.legacy!==null"> (valor anterior: {{nominal(x.legacy)}})</span>.</small>
     <form v-if="storeEdit===x.id" class="basket-priceform" @submit.prevent="saveStorePrice(x)"><label>Total para esta quantidade (€)<input type="number" step=".01" min="0" max="10000" inputmode="decimal" v-model="storeDraft" placeholder="Sem preço"></label><button class="soft" :disabled="busy">Guardar preço da loja</button></form>
     <button v-if="x.total!==null&&quote(x)!==x.total" type="button" class="store-adopt" :disabled="busy" @click="useStoreQuote(x,x.total)">Usar na estimativa</button>
     <small v-else-if="x.total!==null" class="store-source">Já aplicado à estimativa</small>
    </article>
   </details>
   <form class="card form" @submit.prevent="addExtra"><h3>Mais alguma coisa?</h3><div class="two"><label>Artigo<input v-model="extra.name" maxlength="90" placeholder="Ex.: Pão" required></label><label>Quantidade<input v-model="extra.qty" maxlength="50" placeholder="Ex.: 2 unidades"></label></div><button class="primary" :disabled="busy">Adicionar à lista</button></form>
   <form class="card form" @submit.prevent="write({type:'budget',courses:cash(budgets.courses),rest:cash(budgets.rest)})"><h3>Orçamento da semana</h3><p class="muted">Compras e restaurante são duas contas separadas. A sugestão de 65 € é editável.</p><div class="two"><label>Compras (€)<input type="number" step=".01" min="0" max="10000" v-model.number="budgets.courses" required></label><label>Restaurante (€)<input type="number" step=".01" min="0" max="10000" v-model.number="budgets.rest" required></label></div><button class="primary" :disabled="busy">Guardar orçamento</button></form>
  </section>
  <section v-if="tab==='prep'" class="flow"><div class="card tinted"><div class="eyebrow">MENOS TEMPO NA COZINHA</div><h2>Prepara em duas sessões</h2><p>Experimenta cozinhar ao domingo e à quarta. Guarda as doses em caixas pequenas e escreve o nome e a data.</p><label>Simular uma sessão em<input type="date" v-model="cook"></label></div>
   <div v-if="!menu.length" class="card empty">Escolhe refeições na ementa para ver o plano de preparação.</div>
   <div v-else class="prep-grid"><article class="card" v-for="m in menu" :key="m.day+m.slot"><span class="pill" :class="{warm:storage(m).warm}">{{storage(m).tag}}</span><h3>{{label(m)}}</h3><small>{{days[m.day]}} · {{m.label}} · {{m.servings}} doses</small><p>{{storage(m).hint}}</p><p class="muted">{{rec[m.recipe][2]}}</p></article></div>
   <details class="card"><summary>Regras de segurança alimentar</summary><ul><li>Divide em recipientes pequenos e leva ao frio até 2 horas. Prefere frigorífico entre 0 e 5 °C e congelador a −18 °C ou menos.</li><li>Sobras refrigeradas: até 48 horas, ou congela após arrefecer. Arroz cozido: arrefece idealmente em 1 hora e consome em 24 horas se o guardares no frigorífico.</li><li>Descongela no frigorífico. Reaquece só a dose necessária, uma única vez, até estar bem quente por inteiro. Confirma as horas reais, não só a data. O cheiro não indica se está seguro.</li></ul><a href="https://www.food.gov.uk/safety-hygiene/cooking-your-food" target="_blank" rel="noopener noreferrer">Fonte: Food Standards Agency</a></details>
  </section>
  <section v-if="tab==='out'" class="flow"><div class="card tinted"><div class="eyebrow">UMA DECISÃO A DOIS</div><h2>Com que frequência?</h2><p>O teu voto não altera o da outra pessoa. Quando coincidirem, está combinado.</p><div class="action-row"><button v-for="n in [1,2,0]" :key="n" class="soft" :aria-pressed="(entries['vote:'+seat]||0)===n" :disabled="busy" @click="write({type:'vote',vote:n},'Voto guardado.')">{{n?voteLabel(n):'Retirar voto'}}</button></div><div class="voter" v-for="s in ['a','b']" :key="s"><strong>{{names[s]}}</strong><span>{{voteLabel(entries['vote:'+s])}}</span></div><div class="agreement">{{consensus?'Combinado: '+voteLabel(consensus):'Ainda não há acordo.'}}<span v-if="consensus&&outing.date"> · Próxima referência: {{fmt(add(outing.date,consensus*7))}}</span></div></div>
   <form class="card form" @submit.prevent="write({type:'outing',name:outingForm.name,date:outingForm.date,estimate:cash(outingForm.estimate),paid:cash(outingForm.paid)})"><h3>Uma saída nesta semana</h3><p class="muted">Orçamento do restaurante: {{nominal(budget.rest)}}.</p><div class="two"><label>Dia<input type="date" :min="week" :max="add(week,6)" v-model="outingForm.date"></label><label>Local ou ideia<input v-model="outingForm.name" maxlength="100" placeholder="Ex.: Pizzaria"></label><label>Estimativa (€)<input type="number" step=".01" min="0" max="10000" v-model.number="outingForm.estimate" required></label><label>Total pago (€)<input type="number" step=".01" min="0" max="10000" v-model.number="outingForm.paid" required></label></div><p v-if="cash(outingForm.paid||outingForm.estimate)>budget.rest" class="danger">Este valor ultrapassa o orçamento definido.</p><button class="primary" :disabled="busy">Guardar saída</button></form>
  </section>
  <section v-if="tab==='tastes'" class="flow"><div class="card tinted"><div class="eyebrow">PRATOS QUE FAZEM SENTIDO PARA VOCÊS</div><h2>Cada um escolhe.</h2><p>As sugestões dão prioridade aos pratos de que gostam e evitam os termos indicados. Separa os alimentos por vírgulas, por exemplo «frango, massa».</p></div>
   <form class="card form" @submit.prevent="write({type:'taste',...tastes},'Gostos guardados.')"><h3>Os gostos de {{names[seat]}}</h3><label>Prefiro<textarea maxlength="350" v-model="tastes.likes" placeholder="Ex.: frango, massa, batata"></textarea></label><label>Quero evitar<textarea maxlength="350" v-model="tastes.avoids" placeholder="Ex.: atum, salsichas"></textarea></label><p class="muted">Isto não é um filtro de alergénios. Confirma sempre os ingredientes.</p><button class="primary" :disabled="busy">Guardar os meus gostos</button></form>
   <div class="card"><h3>Ideias que combinam convosco</h3><div class="action-row"><span class="pill" v-for="r in pool.slice(0,6)" :key="r">{{rec[r][0]}}</span></div><p v-if="!pool.length" class="empty">Ainda não há sugestões compatíveis.</p></div>
  </section>
 </main>
 <Transition><div v-if="modal" class="modal-shade" @click.self="modal=false" @keydown.esc="modal=false"><form class="modal form" role="dialog" aria-modal="true" aria-labelledby="modalHeading" @submit.prevent="saveMeal()"><div class="section-head"><div><div class="eyebrow">{{days[edit.day]}} · {{edit.slot==='lunch'?'Almoço':'Jantar'}}</div><h2 id="modalHeading">Escolher o prato</h2></div><button class="icon" type="button" @click="modal=false" aria-label="Fechar">×</button></div><label>Prato<select v-model="edit.recipe"><option v-for="(r,k) in rec" :key="k" :value="k">{{r[0]}}</option></select></label><label v-if="edit.recipe==='custom'">Nome do prato<input v-model="edit.title" required maxlength="100"></label><label>Doses<input type="number" step="1" min="1" max="12" v-model.number="edit.servings" required></label><p class="muted">{{rec[edit.recipe][2]}}</p><div class="action-row"><button class="primary" :disabled="busy">Guardar refeição</button><button v-if="mealAt(edit.day,edit.slot)" type="button" class="soft" :disabled="busy" @click="saveMeal(true)">Retirar</button></div></form></div></Transition>
 <footer>Mesa a Dois · O vosso plano, sem ligar à aplicação Budget.</footer><Transition><div v-if="toast" class="toast" role="status">{{toast}}</div></Transition>
</div>
</template>
