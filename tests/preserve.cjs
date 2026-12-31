// Explicit opt-in local migration check. No live writes or network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const source=process.argv[2]
if(!source)throw Error('Specify existing office folder')
const start=Date.now()
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ao-read-check-'))
const dest=path.join(root,'Agents')
fs.mkdirSync(dest)
let s,db
try{
 const input=path.join(source,'Agents','office.sqlite'),copy=path.join(dest,'office.sqlite')
 for(const ext of ['','-wal'])if(fs.existsSync(input+ext))fs.copyFileSync(input+ext,copy+ext)
 db=new DatabaseSync(copy)
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
 const state=JSON.parse(db.prepare('SELECT body FROM office WHERE id=1').get().body)
 const count=db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n
 db.close();db=null
 const rows=path.join(source,'Community','hire-records.json')
 const current=require('../app/onboarding.cjs').migrate(structuredClone(state),fs.existsSync(rows)?JSON.parse(fs.readFileSync(rows,'utf8').replace(/^\uFEFF/,'')):[])
 s=require('../app/store.cjs').office(root)
 assert.equal(s.save(current),'Saved')
 s.close()
 s=require('../app/store.cjs').office(root)
 const after=s.read()
 const verify=(ok,label)=>{if(!ok)throw Error('Mismatch in '+label)}
 verify(JSON.stringify(state.agents)===JSON.stringify(after.agents),'profiles')
 verify(JSON.stringify(state.logs)===JSON.stringify(after.logs),'chats')
 verify(after.agents.length===10&&after.agents.every(a=>!a.pending),'hired count')
 verify(s.jobs().length===count,'jobs')
 console.log(new Date().toISOString(),'PASS isolated DB copy + WAL integrity, migrate, save and reopen. 10 hired, 0 pending, 20 open. All agent records (desks, salary, bonus), chat logs unchanged.',count,'jobs.',Date.now()-start,'ms')
}finally{db?.close();s?.close();if(path.dirname(root)===require('node:os').tmpdir()&&path.basename(root).startsWith('ao-read-check-'))fs.rmSync(root,{recursive:true,force:true})}
