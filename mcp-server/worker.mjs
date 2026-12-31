// One private office per deployment. Separate credentials for desktop and Muse.
const tools={
 list_pending_reviews:'List device-registered candidates with their review status. Never submit invented evidence.',
 submit_hire_review:'Send a genuine candidate video assessment. Attach an MP4 excerpt from the original with moving frames and audible sound, max 900000 bytes. Use actual role and salary from the hiring record. A pass activates the reserved seat. Never guess missing evidence.',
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
 if(name==='list_pending_reviews')return {name,description,inputSchema:{type:'object',properties:{},additionalProperties:false}}
 if(name==='submit_hire_review')return {name,description,inputSchema:{type:'object',properties:reviewFields,required:Object.keys(reviewFields),additionalProperties:false}}
 const properties=name==='claim_task'?{}:{task_id:{type:'string'}}
 if(modifications.includes(name))properties.value={type:'string',maxLength:8000}
 if(name==='post_reply')Object.assign(properties,{message:{type:'string'},status:{enum:['done','failed'],type:'string'},voice_base64:{type:'string'}})
 return {name,description,inputSchema:{type:'object',properties,required:Object.keys(properties).filter(k=>k!=='voice_base64'),additionalProperties:false}}
}
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}})
const str={type:'string',minLength:1,maxLength:4000}
const reviewFields={
 candidate_id:str,candidate_name:str,role:{...str,maxLength:60},salary_gems:{type:'integer',minimum:0,maximum:999999999},
 source_sha256:{type:'string',pattern:'^[a-f0-9]{64}$'},source_name:str,clip_base64:{type:'string',maxLength:1200000},
 script:str,frame_notes:str,audio_notes:str,weakness:str,rating:{type:'number',minimum:0,maximum:10},
 frames_checked:{type:'boolean'},audio_checked:{type:'boolean'},verdict:{type:'string',enum:['pass','fail']}
}
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s)
async function reviewTable(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS hire_reviews (id TEXT PRIMARY KEY,name TEXT NOT NULL,source TEXT UNIQUE,body TEXT,revision INTEGER DEFAULT 0,state TEXT DEFAULT 'pending')").bind().run()
}
async function submit(db,a){
 for(const [k,s] of Object.entries(reviewFields)){
  const v=a[k]
  if(s.type==='string'&&(typeof v!=='string'||!v.trim()||v.length>s.maxLength))throw Error('Missing or invalid '+k)
 }
 if(!uuid(a.candidate_id)||!Number.isInteger(a.salary_gems)||a.salary_gems<0||a.salary_gems>999999999||
 !Number.isFinite(a.rating)||a.rating<0||a.rating>10||!['pass','fail'].includes(a.verdict)||
 a.frames_checked!==true||a.audio_checked!==true||!/^[a-f0-9]{64}$/.test(a.source_sha256)||
 !/^[A-Za-z0-9+/]+={0,2}$/.test(a.clip_base64)||atob(a.clip_base64).slice(4,8)!=='ftyp')throw Error('Invalid or missing video evidence')
 const clean=Object.fromEntries(Object.keys(reviewFields).map(k=>[k,a[k]]))
 clean.received_at=new Date().toISOString()
 const r=await db.prepare("UPDATE hire_reviews SET source=?,body=?,revision=revision+1,state='submitted' WHERE id=? AND name=? AND state IN ('pending','rejected','failed')").bind(a.source_sha256,JSON.stringify(clean),a.candidate_id,a.candidate_name).run()
 if(!r.meta.changes)throw Error('Unknown candidate, mismatched name or review already submitted')
 return {status:'submitted',desktop_confirmation:'pending'}
}
async function reviewSync(db,m){
 if(!uuid(m.id)||typeof m.name!=='string'||!m.name.trim()||m.name.length>80)return json({error:'Invalid candidate'},400)
 await reviewTable(db)
 await db.prepare('INSERT OR IGNORE INTO hire_reviews(id,name) VALUES(?,?)').bind(m.id,m.name).run()
 if(['hired','rejected','failed'].includes(m.state)&&Number.isInteger(m.revision)){
  await db.prepare("UPDATE hire_reviews SET state=? WHERE id=? AND name=? AND revision=? AND state='submitted'").bind(m.state,m.id,m.name,m.revision).run()
 }
 const row=await db.prepare('SELECT * FROM hire_reviews WHERE id=? AND name=?').bind(m.id,m.name).first()
 if(!row)return json({error:'Mismatch'},409)
 return json({id:m.id,revision:row.revision,state:row.state,evidence:row.state==='submitted'?JSON.parse(row.body):null})
}
async function invoke(db,name,args){
 if(name==='list_pending_reviews'||name==='submit_hire_review'){
  await reviewTable(db)
  if(name==='submit_hire_review')return submit(db,args)
  return (await db.prepare("SELECT id AS candidate_id,name AS candidate_name,state,revision FROM hire_reviews WHERE state!='hired'").bind().all()).results
 }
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
 if(['/device/check','/sync','/reviews'].includes(route)&&/^Bearer [a-f0-9]{64}$/.test(auth)&&/^[a-f0-9]{64}$/.test(env.DEVICE_FINGERPRINT||'')){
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
 if(route==='/reviews')return reviewSync(db,msg)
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
 if(method==='initialize')return ok({protocolVersion:['2025-11-25','2025-06-18','2025-03-26'].includes(params.protocolVersion)?params.protocolVersion:'2025-06-18',serverInfo:{name:'animation-office',version:'0.3.0'},capabilities:{tools:{}}})
 if(method==='ping')return ok({})
 if(method==='tools/list')return ok({tools:Object.entries(tools).map(descriptor)})
 if(method==='tools/call'){
  try{let v=await invoke(db,params.name,params.arguments||{});return ok({content:[{type:'text',text:JSON.stringify(v)}]})}
  catch(e){return ok({isError:true,content:[{type:'text',text:e.message}]})}
 }
 return json({id,jsonrpc:'2.0',error:{code:-32601,message:'Method not found'}})
}}
