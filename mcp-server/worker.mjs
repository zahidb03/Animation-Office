// One private office per deployment. Separate credentials for desktop and Muse.
const tools={
 claim_task:'Claim the next queued task. Return its ID, instructions and agent.',
 read_chat:'Read recent messages shared for this task.',
 get_reference:'Read reference metadata and small media for this task.',
 read_memory:'Read this agent memory summary.',
 update_memory:'Propose a new agent memory in Roman Urdu.',
 update_candidate:'Propose candidate profile corrections for Zahid.',
 save_test:'Submit evidence and a test recommendation for human review.',
 set_cabin_status:'Report actual working, waiting or failed status.',
 post_reply:'Complete this task with a Roman Urdu message. Include optional WebM voice_base64.'
}
const modifications=['update_memory','update_candidate','save_test','set_cabin_status']
const descriptor=([name,description])=>{
 const properties=name==='claim_task'?{}:{task_id:{type:'string'}}
 if(modifications.includes(name))properties.value={type:'string',maxLength:8000}
 if(name==='post_reply')Object.assign(properties,{message:{type:'string'},status:{enum:['done','failed'],type:'string'},voice_base64:{type:'string'}})
 return {name,description,inputSchema:{type:'object',properties,required:Object.keys(properties).filter(k=>k!=='voice_base64'),additionalProperties:false}}
}
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}})
async function invoke(db,name,args){
 const now=Date.now()
 if(name==='claim_task'){
  let row=await db.prepare('UPDATE jobs SET claimed=? WHERE id=(SELECT id FROM jobs WHERE reply IS NULL AND (claimed IS NULL OR claimed<?) ORDER BY received LIMIT 1) RETURNING payload').bind(now,now-1800000).first()
  if(!row)return {queue:'empty'}
  let {media,chat,memory,...task}=JSON.parse(row.payload)
  return task
 }
 const row=await db.prepare('SELECT * FROM jobs WHERE id=?').bind(args.task_id).first()
 if(!row?.claimed)throw Error('Claim a valid task first')
 let p=JSON.parse(row.payload)
 if(name==='read_chat')return p.chat
 if(name==='read_memory')return p.memory
 if(name==='get_reference')return {reference:p.reference,media:p.media}
 if(row.reply)throw Error('Already closed')
 if(name==='post_reply'){
  if(!['done','failed'].includes(args.status)||!args.message?.trim()||args.message.length>12000||args.voice_base64?.length>1350000)throw Error('Invalid reply')
  let reply={task_id:p.id,agent:p.agent,message:args.message,status:args.status,voice_base64:args.voice_base64,completed_at:new Date().toISOString()}
  let result=await db.prepare('UPDATE jobs SET reply=? WHERE id=? AND reply IS NULL').bind(JSON.stringify(reply),p.id).run()
  return {recorded:result.meta.changes===1}
 }
 if(!modifications.includes(name)||typeof args.value!=='string'||args.value.length>8000)throw Error('Invalid update')
 if(name==='set_cabin_status'&&!['working','waiting','failed'].includes(args.value))throw Error('Invalid status')
 await db.prepare('INSERT INTO updates(task,op,value) VALUES(?,?,?)').bind(p.id,name,args.value).run()
 return {queued_for_desktop:true}
}
export default {async fetch(req,env){
 let route=new URL(req.url).pathname
 const auth=req.headers.get('Authorization')||''
 const key=route==='/mcp'?env.MUSE_KEY:env.DEVICE_KEY
 let allowed=Boolean(key&&env.MUSE_KEY!==env.DEVICE_KEY&&auth==='Bearer '+key)
 if(['/device/check','/sync'].includes(route)&&/^Bearer [a-f0-9]{64}$/.test(auth)&&/^[a-f0-9]{64}$/.test(env.DEVICE_FINGERPRINT||'')){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(auth.slice(7)))
  const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
  allowed=allowed||id===env.DEVICE_FINGERPRINT
 }
 if(!allowed)return json({error:'Unauthorized'},401)
 if(req.method!=='POST')return new Response(null,{status:405})
 if(route==='/device/check')return json({authorized:true})
 let body=await req.text()
 if(body.length>1700000)return json({error:'Too large'},413)
 let msg
 try{msg=JSON.parse(body)}catch{return json({error:'Invalid JSON'},400)}
 const db=env.DB
 if(route==='/sync'){
  let {job,id}=msg
  if(!/^[a-f0-9-]{36}$/.test(id)||job&&job.id!==id)return json({error:'Invalid ID'},400)
  if(job)await db.prepare('INSERT OR IGNORE INTO jobs(id,payload,received) VALUES(?,?,?)').bind(id,JSON.stringify(job),Date.now()).run()
  let row=await db.prepare('SELECT claimed,reply FROM jobs WHERE id=?').bind(id).first()
  if(!row)return json({error:'Unknown task'},404)
  let {results}=await db.prepare('SELECT * FROM updates WHERE task=? ORDER BY id').bind(id).all()
  return json({id,claimed:row.claimed,reply:JSON.parse(row.reply),updates:results})
 }
 if(route!=='/mcp')return json({},404)
 const {id,method,params={}}=msg
 const ok=result=>json({id,jsonrpc:'2.0',result})
 if(id===undefined)return new Response(null,{status:202})
 if(method==='initialize')return ok({protocolVersion:['2025-11-25','2025-06-18','2025-03-26'].includes(params.protocolVersion)?params.protocolVersion:'2025-06-18',serverInfo:{name:'animation-office',version:'0.1.0'},capabilities:{tools:{}}})
 if(method==='ping')return ok({})
 if(method==='tools/list')return ok({tools:Object.entries(tools).map(descriptor)})
 if(method==='tools/call'){
  try{let v=await invoke(db,params.name,params.arguments||{});return ok({content:[{type:'text',text:JSON.stringify(v)}]})}
  catch(e){return ok({isError:true,content:[{type:'text',text:e.message}]})}
 }
 return json({id,jsonrpc:'2.0',error:{code:-32601,message:'Method not found'}})
}}
