const $ = s=>document.querySelector(s)
const paths = {
  pr:'M5 6v12M13 4h3q3 0 3 4v9M15 1l-3 3 3 3 M8 4a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 20a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 20a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M9 13h6M9 17h5',
  play:'M6 3l14 9-14 9z', branch:'M6 2v14M18 8q0 6-12 6M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  target:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 1v5m0 12v5M1 12h5m12 0h5M11 12h2',
  arrow:'M5 12h14m-6-6 6 6-6 6', down:'M5 9l7 7 7-7', terminal:'M4 5l7 7-7 7M13 19h7'
}
function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',paths[name]);svg.append(path);return svg
}
function el(tag,cls,...children){
  const node=document.createElement(tag)
  node.className=cls
  node.append(...children)
  return node
}
const span=(s,c='')=>el('span',c,s)
const row=(...args)=>el('div','row',...args)
const section=s=>el('h2','',s)
const locationOf=h=>h.path+':'+h.line
const labels={verified:'Verified regression','both-fail':'Fails on base too',pass:'No regression found by this check',inconclusive:'Inconclusive'}
const details={
  retry:['Documented retry limit','The new wording adds what happens after retries run out.','Does the client stop and report an error after exhausting retries?'],
  export:['Export header compatibility','The second column changes from full_name to customer_name.','Which readers still expect full_name?'],
  pagination:['Pagination offset changed','The collector now advances by twice the page size instead of the number of rows returned.','Does the next request start immediately after the last collected row?'],
  'completion-log':['Does the job announce success too early?','The caller logs success as soon as the collector returns.','Can this path report success after an incomplete sync?'],
  docs:['Schedule copy','Only the schedule sentence changed. It doesn’t affect how the collector advances through pages.','Does the documented time match the job schedule?']
}
async function api(path,id) {
  const response=await fetch('/api/'+path,id?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}:{})
  if(!response.ok)throw Error('Request failed')
  return response.json()
}
const {prs:fixtures}=await api('prs')
let prs=structuredClone(fixtures)
let pr=prs[0]
const run=$('#run'), inspector=$('aside'), main=$('main')
function info(p,h){
  const verdict=p.result?.verdict
  if(h.id==='retry'||h.id==='export')return [
    verdict==='verified'?'Legacy header no longer matches':details[h.id][0],
    p.busy?'Checking…':labels[verdict]||'Not checked',
    verdict==='verified'?'fail':verdict==='pass'?'pass':'muted']
  if(h.id==='pagination')return [verdict==='verified'?'Pagination skips the second page':details[h.id][0],p.busy?'Checking…':labels[verdict]||'Check first',verdict==='verified'?'fail':verdict==='pass'?'pass':'attention']
  if(h.id==='completion-log')return [details[h.id][0],'Needs human review','attention']
  return [details[h.id]?.[0]||p.title,'Not checked','muted']
}
function button(cls,action,...children){
  const b=el('button',cls,...children);b.onclick=action;return b
}
function render(){
  const active=document.activeElement.id
  run.disabled=!!pr.busy||!!pr.explaining
  run.replaceChildren(icon('play'),pr.busy?'Checking…':pr.result?'Re-run checks':'Run checks')
  $('#context').replaceChildren(icon('branch'),pr.repo,span('/'),span(pr.branch,'mono'))
  $('nav').replaceChildren(row(section('Pull requests'),span(String(prs.length),'count')),...[...prs].sort((a,b)=>Number(b.result?.verdict==='verified')-Number(a.result?.verdict==='verified')).map(p=>{
    const [_,status,color]=info(p,p.hunks[0])
    const b=button('pr',()=>{pr=p;render();main.scrollTop=inspector.scrollTop=0},
      row(icon('pr'),span('#'+p.id,'mono'),span(p.repo)),el('strong','',p.title),span(status,'status '+color))
    b.id='pr'+p.id;b.setAttribute('aria-current',p===pr);return b
  }))
  const areas=el('div','areas')
  const files=el('div','files')
  for(const [i,h] of pr.hunks.entries()){
    const [title,status,color]=info(pr,h)
    const pick=()=>select(h,true)
    const b=button('area',pick,span(String(i+1).padStart(2,'0'),'rank mono'),el('div','',el('strong','',title),el('div','mono path',locationOf(h))),span(status,'status '+color))
    b.id='area-'+h.id
    areas.append(b)
    const file=button('filename',pick,icon('down'),icon('file'),h.path,span('+1','added'),span('−1','removed'))
    file.id='file-'+h.id
    const code=el('div','code')
    let old=0,fresh=0
    for(const line of h.lines){
      const sign=line[0],content=line.slice(1)
      const source=el('code','')
      for(const part of content.split(/('[^']*'|\b(?:export|async|function|let|const|await|if|break|while|return|import|from|true|\d+)\b|\b\w+(?=\())/g))
        source.append(span(part,part.startsWith("'")?'string':/^\d+$/.test(part)?'number':/^(collectCustomers|fetchPage|push|log|syncCustomers)$/.test(part)?'fn':/^[a-z]+$/.test(part)?'keyword':''))
      const entry=el('div','line '+(sign==='+'?'plus':sign==='-'?'minus':''),span(sign==='+'?'':String(++old)),span(sign==='-'?'':String(++fresh)),span(sign),source)
      if(sign==='+')entry.id=h.id
      code.append(entry)
    }
    files.append(el('section','file',file,code))
  }
  main.replaceChildren(el('h1','',pr.title,span(' #'+pr.id)),row(icon('branch'),span('main','mono'),'←',span(pr.branch,'mono'),span('·'),pr.hunks.length+(pr.hunks.length===1?' file changed':' files changed')),
    section('Review areas'),areas,
    row(section('Unified diff'),span('+'+pr.hunks.length,'added mono'),span('−'+pr.hunks.length,'removed mono'),button('jump',()=>inspector.scrollIntoView(),'View evidence ↓')),files)
  select(pr.selected||pr.hunks[0],false)
  if(active)document.getElementById(active)?.focus({preventScroll:true})
}
function select(h,jump){
  pr.selected=h
  $('[role=status]').textContent=''
  for(const f of pr.hunks){
    $('#area-'+f.id)?.setAttribute('aria-pressed',h===f)
    $('#file-'+f.id).parentElement.classList.toggle('selected',h===f)
  }
  const [title,status,color]=info(pr,h)
  inspector.replaceChildren(row(icon('target'),section('Evidence inspector')),el('h3','',title),el('div','mono path',locationOf(h)),span(h.id==='docs'?'Lower priority · '+status:status,'status '+color))
  const local=details[h.id], result=pr.result
  if(local){
    const guide=pr.guides?.find(a=>a.hunkId===h.id)
    if(guide){
      inspector.append(section('Agent analysis'),el('small','',guide.model),el('p','',guide.whyReview),
        section(h===pr.hunks[0] && result?.verdict==='verified'?'Suggested fix':'Suggested follow-up'),el('p','notice',guide.suggestion))
    }else inspector.append(section('What changed'),el('p','',local[1]))
    inspector.append(section('Evidence'))
    if(h===pr.hunks[0] && result && !pr.busy) evidence(result)
    else inspector.append(el('p','notice',h===pr.hunks[0]?(pr.busy?'Comparing base and head…':'Not run · Run checks to compare base and head.'):h.id==='docs'?'Schedule accuracy hasn’t been checked.':'Not covered by the collector check'))
    inspector.append(section('Reviewer question'),el('p','question',guide?.reviewerQuestion||local[2]))
    if(!guide)inspector.append(el('small','','Local explanation'))
    if(result && !pr.busy && result.base){
      const ask=button('ask',explain,pr.explaining?'Explaining…':'Explain changes')
      ask.disabled=!!pr.explaining
      ask.id='explain'
      inspector.querySelector('.status').after(ask)
      if(pr.message)ask.after(el('p','agent-message',pr.message))
    }
  }
  if(jump){
    inspector.scrollTop=0
    $('#'+h.id).scrollIntoView({block:'nearest',inline:'nearest'})
  }
}
function evidence(r){
  const {base,head}=r
  if(base?.count!=null && head?.count!=null)
    inspector.append(el('div','outcome',String(base.count),icon('arrow'),span(String(head.count),head.status==='fail'?'fail':''),el('small','','records')))
  const raw=el('details','',el('summary','', 'Raw output'))
  for(const [key,obs] of [['BASE',base],['HEAD',head]]){
    if(!obs)continue
    inspector.append(el('div','result mono',key,span(obs.status.toUpperCase(),obs.status),span(obs.value!=null ? obs.value+(r.hunkId==='retry'?' retries':'') : obs.count==null?'—':obs.count+'/'+obs.expected)))
    if(obs.error)inspector.append(el('p','',obs.error))
    raw.append(el('pre','',key+' · exit '+obs.exitCode+'\n'+obs.stdout+'\n'+obs.stderr))
  }
  if(r.reason && r.verdict!=='verified')inspector.append(el('p','',r.reason))
  inspector.append(el('div','check mono',icon('terminal'),r.checkId),el('p','',r.assertion))
  for(const o of [base,head])if(o?.offsets){
    inspector.append(row(o.revision.toUpperCase()+' offsets',span('['+o.offsets.join(', ')+']','mono')))
    if(o.firstMissing!=null)inspector.append(row('First missing ID',span(String(o.firstMissing),'mono fail')))
  }
  inspector.append(raw)
}
$('#reset').onclick=()=>{
  // Pending requests retain their old PR objects and cannot update this presentation.
  prs=structuredClone(fixtures)
  pr=prs[0]
  render()
  for(const pane of [window,$('nav'),main,inspector]) pane.scrollTo(0,0)
  run.focus({preventScroll:true})
  $('[role=status]').textContent='Demo reset. PR 42 ready to check.'
}
run.onclick=async()=>{
  const p=pr
  p.busy=true;p.guides=[];p.message=null;render()
  try{p.result=await api('check',p.id)}
  catch{p.result={verdict:'inconclusive',reason:'The local check request failed. Re-run checks to retry.',checkId:'',assertion:''}}
  finally{p.busy=false;if(prs.includes(p))render();if(pr===p){$('[role=status]').textContent=labels[p.result.verdict]}}
}
async function explain(){
  const p=pr;p.explaining=true;p.message=null;render();inspector.scrollTop=0
  try{
    const response=await api('explain',p.id)
    p.guides=Array.isArray(response)?response:[]
    if(response.missingKey)p.message='Add OPENROUTER_API_KEY to .env, save, then try again. Local explanation shown.'
    else if(p.guides.length)p.message=null
  }catch{p.guides=[]}
  if(!p.guides.length && !p.message)p.message='Free model unavailable. Showing local explanation.'
  p.explaining=false;if(pr===p)render()
}
render()
