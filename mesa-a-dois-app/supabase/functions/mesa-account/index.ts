const origin='https://danielteixeiradd7.github.io'
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'}
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers})
const fail=(status:number,error:string)=>reply(status,{error})
const keyPattern=/^[a-f0-9]{64}$/
const uuidPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return fail(405,'Método não permitido.')
 const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),url=Deno.env.get('SUPABASE_URL')
 if(!service||!url)return fail(503,'A vossa mesa está temporariamente indisponível.')
 const request=(path:string,method:string,body?:unknown,auth='Bearer '+service)=>fetch(url+path,{
  method,headers:{apikey:service,authorization:auth,'Content-Type':'application/json'},
  body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
 })
 const db=async(name:string,args:Record<string,unknown>)=>{
  const r=await request('/rest/v1/rpc/'+name,'POST',args)
  if(!r.ok)throw Error('db')
  return await r.json()
 }
 try{
  const raw=await req.text()
  if(raw.length>5500)return fail(413,'Pedido demasiado grande.')
  let data
  try{data=JSON.parse(raw)}catch{return fail(400,'Pedido inválido.')}
  if(!data||typeof data!=='object')return fail(400,'Pedido inválido.')
  if(data.operation==='setup'||data.operation==='reset'){
   const purpose=data.operation, email=typeof data.email==='string'?data.email.trim().toLowerCase():'', password=data.password
   if(typeof data.proof!=='string'||!keyPattern.test(data.proof)||typeof data.recovery_hash!=='string'||!keyPattern.test(data.recovery_hash)
     ||typeof password!=='string'||password.length<12||new TextEncoder().encode(password).length>72
     ||(purpose==='setup'&&(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))))return fail(400,'Verifica os dados introduzidos.')
   const lock=crypto.randomUUID()
   const gate=(action:string,subject:string|null=null,new_recovery:string|null=null)=>db('mesa_account_gate',{action,purpose,proof:action==='start'?data.proof:null,lock_token:lock,subject,new_recovery})
   const claim=await gate('start')
   if(!claim)return fail(403,purpose==='setup'?'O convite é inválido, expirou ou já foi usado.':'A chave de recuperação é inválida ou já foi usada.')
   let ID=claim.account_id
   try{
    const auth=purpose==='setup'
     ?await request('/auth/v1/admin/users','POST',{email,password,email_confirm:true})
     :await request('/auth/v1/admin/users/'+String(ID),'PUT',{password})
    if(!auth.ok){
      await gate('abort')
      return fail(auth.status===429?429:400,purpose==='setup'?'Não foi possível criar a conta com esse e-mail e palavra-passe.':'Não foi possível alterar a palavra-passe. Verifica a nova palavra-passe.')
    }
    const result=await auth.json()
    if(purpose==='setup')ID=result.id??result.user?.id
    if(typeof ID!=='string'||!uuidPattern.test(ID))throw Error('identity')
    const done=await gate('finish',ID,data.recovery_hash)
    if(!done?.ok)throw Error('finish')
    return reply(200,{ok:true})
   }catch{
    try{await gate('abort')}catch{}
    return fail(503,'Não foi possível terminar. Tenta entrar com a palavra-passe escolhida ou mantém esta página aberta e repete.')
   }
  }
  if(!['read','write'].includes(data.operation)||typeof data.week_start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data.week_start))return fail(400,'Pedido inválido.')
  const authorization=req.headers.get('authorization')||''
  if(!/^Bearer [A-Za-z0-9._-]{30,6000}$/.test(authorization))return fail(401,'Entra na tua conta Mesa a Dois.')
  const auth=await request('/auth/v1/user','GET',undefined,authorization)
  if(auth.status===401||auth.status===403)return fail(401,'A sessão expirou. Entra novamente.')
  if(!auth.ok)return fail(503,'Não foi possível verificar a sessão.')
  const user=await auth.json()
  if(typeof user.id!=='string'||!uuidPattern.test(user.id)||user.is_anonymous===true)return fail(403,'Esta conta não tem acesso a esta mesa.')
  const result=await db('mesa_account_data',{account_id:user.id,operation:data.operation,week_start:data.week_start,payload:data.payload??{}})
  return reply(result?.denied?403:200,result?.denied?{error:'Esta conta não tem acesso a esta mesa.'}:result)
 }catch{return fail(503,'Não foi possível contactar a vossa mesa. Tenta novamente.')}
})

