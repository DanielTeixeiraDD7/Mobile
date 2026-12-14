// Verify sessions with the original Budget Auth project; only Mesa holds meal data.
const budgetUrl="https://uxtkxttjapafvdfomqhx.supabase.co"
const budgetKey="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV4dGt4dHRqYXBhZnZkZm9tcWh4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIyMzQzNTEsImV4cCI6MjEwNzgxMDM1MX0.YzCH1hx0Hd5SxrDjft0J-HWYY2Wc37sWY1uqmo82t5w"
const allowedOrigin='https://danielteixeiradd7.github.io'
const headers={'Access-Control-Allow-Origin':allowedOrigin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'}
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers})
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply(405,{error:'Método não permitido.'})
 const authorization=req.headers.get('authorization')||''
 if(!/^Bearer [A-Za-z0-9._-]{30,6000}$/.test(authorization))return reply(401,{error:'Entra com a tua conta do Budget.'})
 try{
  const raw=await req.text()
  if(raw.length>5500)return reply(413,{error:'Pedido demasiado grande.'})
  let data
  try{data=JSON.parse(raw)}catch{return reply(400,{error:'Pedido inválido.'})}
  if(!data||!['read','write'].includes(data.operation)||typeof data.week_start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data.week_start))return reply(400,{error:'Pedido inválido.'})
  const options={cache:'no-store' as const,redirect:'error' as const,signal:AbortSignal.timeout(8000)}
  const auth=await fetch(budgetUrl+'/auth/v1/user',{...options,headers:{apikey:budgetKey,authorization}})
  if(auth.status===401||auth.status===403)return reply(401,{error:'A sessão do Budget expirou. Entra novamente.'})
  if(!auth.ok)return reply(503,{error:'O Budget não conseguiu verificar a sessão.'})
  const user=await auth.json()
  if(typeof user.id!=='string'||!user.email_confirmed_at||user.is_anonymous===true)return reply(403,{error:'Esta conta do Budget não tem acesso a esta mesa.'})
  const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const url=Deno.env.get('SUPABASE_URL')
  if(!service||!url)return reply(503,{error:'A vossa mesa está temporariamente indisponível.'})
  const rpc=await fetch(url+'/rest/v1/rpc/mesa_budget_api',{
    ...options,method:'POST',
    headers:{apikey:service,authorization:'Bearer '+service,'content-type':'application/json'},
    body:JSON.stringify({budget_user:user.id,operation:data.operation,week_start:data.week_start,payload:data.payload??{}})
  })
  if(!rpc.ok)return reply(rpc.status===400?400:503,{error:rpc.status===400?'Pedido inválido.':'A vossa mesa está temporariamente indisponível.'})
  const result=await rpc.json()
  return reply(result?.denied?403:200,result)
 }catch{return reply(503,{error:'Não foi possível contactar a vossa mesa. Tenta novamente.'})}
})

