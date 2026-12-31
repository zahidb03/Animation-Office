const {randomUUID}=require('node:crypto')
const key=name=>String(name||'').trim().toLowerCase()
function migrate(state,rows=[]){
 if(!Array.isArray(rows))throw Error('Invalid local hire list')
 state.drafts??=[]
 if(state.candidate){
  state.drafts.push({...state.candidate,id:randomUUID()})
  delete state.candidate
 }
 for(const row of rows){
  const name=String(row?.name||'').trim()
  if(!name||name.length>35||state.agents.some(a=>key(a.name)===key(name)))continue
  if(state.agents.length>=30)break
  const index=state.drafts.findIndex(c=>key(c.agent)===key(name))
  const c=index>=0?state.drafts.splice(index,1)[0]:{id:randomUUID(),results:{},agent:name}
  const i=state.agents.length
  c.id??=randomUUID();c.results??={}
  c.role=c.role||String(row.role||'')
  c.salary=c.salary??row.salary??''
  const salary=c.salary!==''&&Number.isSafeInteger(+c.salary)&&+c.salary>=0?+c.salary:null
  state.agents.push({name,role:c.role||'Pending review',salary,needs:'—',desk:{floor:1+Math.floor(i/5),number:1+i%5},pending:true,application:c})
  state.logs[i]??=[]
 }
 return state
}
module.exports={migrate}
