import { agentConfig, explain } from './reviewer.mjs'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
function hunk(id, path, folder='') {
  const snapshot = revision => read(`fixtures/${folder}${revision}/${path}`).trimEnd().split('\n')
  const base = snapshot('base')
  const head = snapshot('head')
  const index = base.findIndex((s,i) => head[i] !== s)
  if (index < 0 || base.length !== head.length || base.some((s,i)=> i !== index && head[i] !== s))
    throw Error('Expected one replacement in ' + path)
  const lines = base.flatMap((s,i) => i === index ? ['-'+s,'+'+head[i]] : [' '+s])
  return {id,path,line:index+1,lines,diff:`--- a/${path}\n+++ b/${path}\n@@ -1,${base.length} +1,${head.length} @@\n`+lines.join('\n')}
}
function queue() {
  return [
    {id:42,title:'Speed up nightly customer sync',repo:'data-pipeline',branch:'faster-sync',hunks:[
      hunk('pagination','src/batch.mjs'),hunk('completion-log','src/sync.mjs'),hunk('docs','README.md')]},
    {id:41,title:'Clarify retry docs',repo:'data-pipeline',branch:'retry-docs',hunks:[
      hunk('retry','docs/retry.md','pr-41/')]},
    {id:40,title:'Rename export column',repo:'analytics',branch:'export-column',hunks:[
      hunk('export','src/export.mjs','pr-40/')]}
  ]
}
const files = {'/':['index.html','text/html'],'/app.css':['app.css','text/css'],'/app.js':['app.js','text/javascript']}
const states = new Map(queue().map(pr=>[pr.id,{}]))
createServer(async (req,res)=>{
  const route = req.url
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'")
  const json = (value,code=200)=> res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(value))
  try {
    if (!['localhost:3000','127.0.0.1:3000','[::1]:3000'].includes(req.headers.host)) return json({},403)
    if (req.method==='GET' && Object.hasOwn(files,route)) {
      const [file,type]=files[route]
      const body=read('public/'+file)
      return res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(body)
    }
    if (req.method==='GET' && route==='/api/prs') return json({prs:queue(),configured:Boolean(agentConfig())})
    if(req.method!=='POST'||!['/api/check','/api/explain'].includes(route)) return json({},404)
    if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host) return json({},403)
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type'])) return json({},415)
    let body=''
    for await(const chunk of req){body+=chunk;if(body.length>128)return json({},413)}
    let data
    try {data=JSON.parse(body)} catch {return json({},400)}
    const state=states.get(data?.id)
    if(!state || Object.keys(data).length!==1) return json({error:'Unknown fixture'},400)
    if(route==='/api/check'){
      const {runCheck}=await import('./check.mjs')
      state.running ??= runCheck(data.id).then(result=>state.latest=result).finally(()=>state.running=null)
      return json(await state.running)
    }
    if(!state.latest || state.running || state.explaining) return json({},409)
    state.explaining=true
    try {
      if(!agentConfig()) return json({missingKey:true})
      return json(await explain(queue().find(p=>p.id===data.id).hunks,state.latest))
    } finally {state.explaining=false}
  }catch(error){console.error(error.code ?? error.name); json({error:'Could not load the local fixture.'},500)}
}).listen(3000,'localhost',()=>console.log('Sightline · http://localhost:3000'))
