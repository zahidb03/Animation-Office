const fs=require('node:fs')
const duties={'agent 5':'Editing','agent 3':'Script','arslan':'Animation','agent 4':'QA','agent 1':'Voice',sufyan:'Render',waqas:'Motion',shayan:'QA',tahir:'Diagram',adeel:'Sound'}
function activity(db,file){
 db.exec(`CREATE TABLE IF NOT EXISTS timeline(seq INTEGER PRIMARY KEY,task TEXT,source TEXT,kind TEXT,at INTEGER,body TEXT,remote_id INTEGER,UNIQUE(task,remote_id));
 CREATE TRIGGER IF NOT EXISTS keep_history BEFORE DELETE ON timeline BEGIN SELECT RAISE(ABORT,'Append only'); END;
 CREATE TRIGGER IF NOT EXISTS keep_content BEFORE UPDATE ON timeline BEGIN SELECT RAISE(ABORT,'Append only'); END;
 CREATE UNIQUE INDEX IF NOT EXISTS single_pay ON timeline(task) WHERE kind='pay';`)
 const log=(task,source,kind,v,id=null)=>db.prepare('INSERT OR IGNORE INTO timeline(task,source,kind,at,body,remote_id) VALUES(?,?,?,?,?,?)').run(task,source,kind,Date.now(),JSON.stringify(v),id).changes
 const list=()=>db.prepare('SELECT * FROM timeline ORDER BY seq').all().map(x=>({...x,v:JSON.parse(x.body),body:undefined}))
 function ingest(j,rows){
  for(const row of rows){
   if(row.task!==j.id||!Number.isSafeInteger(row.id))throw Error('Invalid task event')
   let v=row.value
   if(['post_agent_event','heartbeat','memory_read'].includes(row.op)){
    v=JSON.parse(v)
    if(v.agent_id!==j.payload.agent||row.op!=='memory_read'&&v.task_id!==j.id)throw Error('Agent mismatch')
   }
   log(j.id,'Muse MCP',row.op,v,row.id)
  }
 }
 function context(p,agent){
  const role=duties[p.agent.toLowerCase()]||agent.role
  const lessons=list().filter(x=>x.kind==='post_agent_event'&&x.v.agent_id===p.agent&&x.v.lesson).slice(-6).map(x=>x.v.lesson)
  return {role,lessons,brain:{name:p.agent,role,weakness:agent.weak,needs:agent.needs,profile:agent.personality,instruction:'Read the matching Muse brain file including preferences and rules. Record real consultation, errors and lessons. Never infer wages or invent progress.'}}
 }
 function output(id){
  const row=db.prepare('SELECT payload,reply,remote FROM jobs WHERE id=?').get(id)
  if(!row)throw Error('Unknown job')
  const p=JSON.parse(row.payload),r=JSON.parse(row.reply)
  const e=list().filter(x=>x.task===id&&x.kind==='post_agent_event').at(-1)?.v
  if(e?.status!=='done'||e.agent_id!==p.agent||!e.check||!Number.isFinite(e.rating)||r?.status!=='done'||r.agent!==p.agent||row.remote!=='answered')throw Error('Verified response required')
  if(e.output_path==='chat'&&['chat','voice_note'].includes(p.type))return {type:'chat',room:p.room}
  if(e.output_url){
   const u=new URL(e.output_url)
   if(u.protocol!=='https:'||u.username||u.password)throw Error('Invalid link')
   return {type:'web',target:u.href}
  }
  const rel=String(e.output_path).replaceAll('\\','/').replace(/^F:\/Animation Office\//i,'')
  if(!/^(Editing|Banayi Videos|Reference|Community)\/.+\.(mp4|mov|webm|wav|mp3|png|jpg|jpeg|pdf|txt|md)$/i.test(rel))throw Error('Unsupported output')
  const target=file(rel),stat=fs.statSync(target)
  if(!stat.isFile()||!stat.size)throw Error('Empty file')
  return {type:'file',target}
 }
 function pay({id,salary,bonus,deduction,reason}){
  output(id)
  if(!list().some(x=>x.kind==='opened'&&x.task===id)||![salary,bonus,deduction].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999)||!reason?.trim())throw Error('Open and verify output first')
  if(!log(id,'Zahid','pay',{salary,bonus,deduction,reason}))throw Error('Already recorded')
 }
 return {log,list,context,ingest,output,pay,cursor:id=>db.prepare('SELECT max(remote_id) AS n FROM timeline WHERE task=?').get(id).n||0}
}
module.exports={activity}
