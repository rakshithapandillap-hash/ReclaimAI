import {useCallback,useEffect,useRef,useState} from 'react'
import type {FormEvent,ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity,ArrowDownLeft,ArrowLeft,ArrowRight,ArrowUpRight,Bell,Box,Check,ChevronRight,CircleHelp,Clock3,Compass,FileText,Fingerprint,ImagePlus,LayoutDashboard,LockKeyhole,LogOut,MapPin,PackageCheck,Plus,ScanLine,Search,ShieldCheck,Sparkles} from 'lucide-react'
import './style.css'

type DemoUser = {id:string;name:string;role:string}
type Config = {user:{name:string;demoRole?:string}|null;gemini:{configured:boolean;state:string;model:string|null};locations:string[];handoverLocations:string[];categories:string[];demo:boolean;demoUsers:DemoUser[];firebase:boolean;storage:string}
type Item = {id:string;kind:'lost'|'found';name:string;category:string;description:string;color:string;features:string;location:string;occurred:string;state:string;mine:boolean;image:string|null}
type Event = {id:string;at:string;agent:string;action:string}
type Match = {id:string;status:string;intelligence:{score:number;factors:Record<string,number|null>;weights:Record<string,number>;method:string;reasons:string[]};questions:string[];remainingAttempts:number;flagged:boolean;meeting:{location:string;when:string}|null;messages:{id:string;at:string;role:string;text:string}[];review:{answers:string[];checks:string[]}|null;expired:boolean;role:'finder'|'claimant';lost:Item;found:Item;events:Event[]}
type Note = {id:string;at:string;message:string;read:boolean;matchId:string}
type Data = {items:Item[];matches:Match[];notifications:Note[];activity:Event[]}
type Page = 'dashboard'|'lost'|'found'|'browse'|'matches'|'notifications'|'reports'|'activity'
type Run = <T,>(action:()=>Promise<T>,message?:string)=>Promise<T|undefined>
const empty:Data={items:[],matches:[],notifications:[],activity:[]}
const initialPage=():Page=>['dashboard','lost','found','browse','matches','notifications','reports','activity'].includes(location.hash.slice(1)) ? location.hash.slice(1) as Page : 'dashboard'
const when=(value:string)=>new Date(value).toLocaleString([], {dateStyle:'medium',timeStyle:'short'})
const post=<T,>(path:string,body:object={})=>api<T>(path,{method:'POST',body:JSON.stringify(body)})
async function api<T>(path:string,options?:RequestInit):Promise<T>{
  const response=await fetch('/api'+path,{...options,headers:options?.body ? {'Content-Type':'application/json'} : undefined})
  const payload=await response.json()
  if (!response.ok) throw new Error(payload.error||'Request failed.')
  return payload
}
const nav=[
  {key:'dashboard',label:'Overview',Icon:LayoutDashboard},
  {key:'browse',label:'Browse items',Icon:Search},
  {key:'matches',label:'Match radar',Icon:ScanLine},
  {key:'reports',label:'My reports',Icon:FileText},
  {key:'notifications',label:'Notifications',Icon:Bell},
  {key:'activity',label:'Agent activity',Icon:Activity}
] as const
const names:Record<Page,string>={dashboard:'Overview',lost:'Report lost item',found:'Report found item',browse:'Browse items',matches:'Match radar',notifications:'Notifications',reports:'My reports',activity:'Agent activity'}
const activeClaim=['Verification Pending','Verified','Manual Review','Approved','Handover Scheduled']
const clueTypes=['Engraving or label','Mark or pattern','Sticker or decoration','Hidden accessory','Other private detail']

function Brand(){return <div className="brand"><span className="brand-icon"><ScanLine size={22}/></span><span>Reclaim<span className="brand-ai">AI</span></span></div>}
function Badge({children}: {children:ReactNode}) {return <span className="badge">{children}</span>}
function Empty({children}: {children:ReactNode}) {return <div className="empty"><Box size={26}/><p>{children}</p></div>}
function Photo({item}:{item:Item}) {return item.image ? <img className="item-photo" src={item.image} alt={item.name} loading="lazy"/> : <div className="no-photo"><Box size={23}/><span>No photo</span></div>}
function ActivityList({events}:{events:Event[]}) {
  return events.length ? <ol className="timeline">{events.map(event=><li key={event.id}><span className="timeline-icon"><Activity size={15}/></span><div><strong>{event.agent}</strong><p>{event.action}</p></div><time dateTime={event.at}>{when(event.at)}</time></li>)}</ol> : <Empty>Agent activity will appear here as your reports are processed.</Empty>
}
function Landing({config,login,busy,run}: {config:Config;login:(id:string,seed?:boolean)=>void;busy:boolean;run:Run}) {
  return <div className="landing"><header className="landing-header"><Brand/><a href="#get-started">Get started <ArrowUpRight size={16}/></a></header>
    <main id="main"><section className="landing-hero"><div>
      <p className="kicker"><ScanLine size={16}/> INTELLIGENT LOST & FOUND</p>
      <h1>Find what you’ve lost.<br/><em>Prove what’s yours.</em></h1>
      <p className="lead">Match missing belongings with found reports, verify ownership privately, and arrange a safe return.</p>
      <div className="actions">{config.demo && <button className="button primary" disabled={busy} onClick={()=>login('demo:maya',true)}>Try the guided demo <ArrowRight size={18}/></button>}<a className="button light" href="#get-started">Open workspace <ArrowDownLeft size={18}/></a></div>
    </div><div className="hero-art" aria-hidden="true"><span className="orbit orbit-a"/><span className="orbit orbit-b"/><span className="orbit orbit-c"/><span className="orbit-line"/><span className="art-center"><ScanLine size={63}/></span><span className="art-node first"><MapPin/></span><span className="art-node second"><Fingerprint/></span><span className="art-node third"><PackageCheck/></span></div></section>
    <section className="landing-features" aria-label="How it works">
      {[{Icon:ScanLine,title:'See why reports match',body:'Compare photos, descriptions, locations and times.'},{Icon:Fingerprint,title:'Verify ownership privately',body:'Answer finder-specific questions without exposing the private clues.'},{Icon:ShieldCheck,title:'Return items safely',body:'Agree on a public meeting spot and confirm with a single-use code.'}].map(({Icon,title,body})=><article key={title}><Icon size={23}/><h2>{title}</h2><p>{body}</p></article>)}
    </section>
    <section className="entry panel" id="get-started"><h2>Open your workspace</h2>
      {config.demo && <><p className="muted">Explore with fictional accounts. Use sample information in this demo.</p><div className="actions">{config.demoUsers.map(profile=><button key={profile.id} className="button light" disabled={busy} onClick={()=>login(profile.id)}>{profile.name} · {profile.role} <ArrowRight size={16}/></button>)}</div></>}
      {config.firebase && <form className="fields" onSubmit={event=>{event.preventDefault();const values=new FormData(event.currentTarget);void run(()=>post('/session',{email:values.get('email'),password:values.get('password')}),'Signed in.')}}><label>Email<input name="email" type="email" required autoComplete="username"/></label><label>Password<input name="password" type="password" required autoComplete="current-password" minLength={6}/></label><button className="button primary" disabled={busy}>Sign in</button></form>}
      {!config.firebase&&!config.demo&&<p>Sign-in is unavailable until Firebase Authentication is configured.</p>}
    </section></main>
  </div>
}

function ReportForm({kind,config,busy,run,done}:{kind:'lost'|'found';config:Config;busy:boolean;run:Run;done:()=>void}) {
  const requestId=useRef(crypto.randomUUID())
  const [filename,setFilename]=useState('')
  const [clueCount,setClueCount]=useState(2)
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const read=(name:string)=>String(form.get(name)||'')
    const response=await run(async()=>{
      const image=form.get('photo') as File
      let photo:string|undefined
      if (image?.size) {
        if (image.size>2_000_000) throw new Error('Choose an image smaller than 2 MB.')
        photo=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader()
          reader.onload=()=>resolve(String(reader.result))
          reader.onerror=()=>reject(new Error('Could not read the image.'))
          reader.readAsDataURL(image)
        })
      }
      const clues=kind==='found' ? Array.from({length:clueCount},(_,i)=>({question:read('clueType'+i),answer:read('clue'+i)})) :
        read('ownerDetail') ? [{question:'Owner’s private reference',answer:read('ownerDetail')}] : []
      return post<Item>('/reports',{requestId:requestId.current,kind,name:read('name'),category:read('category'),
        description:read('description'),color:read('color'),features:read('features'),location:read('location'),
        occurred:new Date(read('occurred')).toISOString(),clues,photo})
    },'Report saved.')
    if (response) done()
  }
  return <form className="report-form" onSubmit={submit}>
    <section className="panel"><h2>Item details</h2><p className="muted">Use details that are safe to share on the listing.</p>
      <div className="fields"><label>Item name<input name="name" required minLength={3} maxLength={80} placeholder="e.g. Forest green bottle"/></label>
        <label>Category<select name="category" required defaultValue=""><option value="" disabled>Select category</option>{config.categories.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Color<input name="color" required minLength={2} maxLength={70} placeholder="e.g. Forest green"/></label>
        <label>Visible features<input name="features" maxLength={230} placeholder="e.g. Matte finish, black lid"/></label>
        <label className="wide">Description<textarea name="description" required minLength={12} maxLength={650} rows={4} placeholder="Describe the item so someone can recognize it."/></label>
        <label className="wide upload"><ImagePlus size={23}/><span>{filename || 'Add a photo'} <small>Optional · JPEG, PNG or WebP · up to 2 MB</small></span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" onChange={event=>setFilename(event.target.files?.[0]?.name || '')}/></label>
      </div></section>
    <section className="panel"><h2>Location and time</h2><div className="fields">
      <label>Location<select name="location" defaultValue="" required><option value="" disabled>Select location</option>{config.locations.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Approximate date and time<input type="datetime-local" name="occurred" required/></label></div></section>
    <section className="panel"><h2><LockKeyhole size={19}/> Private ownership details</h2><p className="muted">Keep answers out of the description and photo. Only the verification service checks expected answers.</p>
      {kind==='found' ? <>
        {Array.from({length:clueCount},(_,i)=><div key={i} className="fields clue-row">
          <label>Clue {i+1} type<select name={'clueType'+i} defaultValue={clueTypes[i]}>{clueTypes.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Expected answer {i+1}<input name={'clue'+i} required minLength={2} maxLength={180} autoComplete="off"/></label>
        </div>)}
        {clueCount<4 && <button type="button" className="button light" onClick={()=>setClueCount(clueCount+1)}><Plus size={17}/> Add a clue</button>}
      </> : <label>Your private reference (optional)<textarea name="ownerDetail" minLength={2} maxLength={180} rows={2}/></label>}
    </section>
    <button className="button primary" disabled={busy}>{busy ? 'Saving and checking for matches…' : 'Submit '+kind+' report'} <ArrowRight size={17}/></button>
  </form>
}

function ItemGrid({items,emptyLabel,busy,retry}:{items:Item[];emptyLabel:string;busy:boolean;retry:(id:string)=>void}){
  return items.length ? <div className="items">{items.map(item=><article className="panel item" key={item.id}><Photo item={item}/><div className="item-content"><div className="row"><Badge>{item.kind==='lost'?'Lost':'Found'}</Badge><span className="muted compact">{item.state}</span></div><h3>{item.name}</h3><p>{item.description}</p><p className="compact"><MapPin size={15}/> {item.location}</p><p className="compact"><Clock3 size={15}/> {when(item.occurred)}</p>{item.mine && ['Reported','Analyzing'].includes(item.state) && <button className="button light" disabled={busy} onClick={()=>retry(item.id)}>Retry analysis</button>}</div></article>)}</div> : <Empty>{emptyLabel}</Empty>
}
function Browse({data,config,busy,retry}:{data:Data;config:Config;busy:boolean;retry:(id:string)=>void}){
  const [query,setQuery]=useState('')
  const [kind,setKind]=useState('')
  const [category,setCategory]=useState('')
  const [location,setLocation]=useState('')
  const [limit,setLimit]=useState(12)
  const items=data.items.filter(item=>(!kind||kind===item.kind)&&(!category||category===item.category)&&(!location||location===item.location)&&
    [item.name,item.description,item.color,item.location].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <><div className="filters panel"><label>Search reports<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search items"/></label>
    <label>Report type<select value={kind} onChange={event=>setKind(event.target.value)}><option value="">All types</option><option value="lost">Lost</option><option value="found">Found</option></select></label>
    <label>Category<select value={category} onChange={event=>setCategory(event.target.value)}><option value="">All categories</option>{config.categories.map(value=><option key={value}>{value}</option>)}</select></label>
    <label>Location<select value={location} onChange={event=>setLocation(event.target.value)}><option value="">All locations</option>{config.locations.map(value=><option key={value}>{value}</option>)}</select></label></div>
    <p className="muted" aria-live="polite">{items.length} {items.length===1?'report':'reports'}</p>
    <ItemGrid items={items.slice(0,limit)} emptyLabel="No reports match these filters." busy={busy} retry={retry}/>{items.length>limit && <button className="button light more" onClick={()=>setLimit(limit+12)}>Show more reports</button>}</>
}

function MatchList({matches,open}:{matches:Match[];open:(id:string)=>void}){
  return matches.length ? <ul className="match-list">{matches.map(match=><li key={match.id}><button onClick={()=>open(match.id)}><span className="match-icon"><ScanLine size={21}/></span><span><strong>{match.lost.name}</strong><small>{match.status} · {match.intelligence.method}</small></span><Badge>{match.intelligence.score}/100</Badge><ChevronRight size={18}/></button></li>)}</ul> : <Empty>New potential matches will appear here automatically.</Empty>
}
function MatchDetail({match,config,run,busy,back}:{match:Match;config:Config;run:Run;busy:boolean;back:()=>void}){
  const [code,setCode]=useState<{code:string;expires:string}|null>(null)
  const act=(action:string,extra:object={},message?:string)=>run(()=>post<{ok?:boolean;code?:string;expires?:string}>('/matches/'+match.id,{action,...extra}),message)
  const claimant=match.role==='claimant'
  const recommended=config.handoverLocations.includes(match.found.location) ? match.found.location : config.handoverLocations[0]
  function fromForm(event:FormEvent<HTMLFormElement>,submit:(data:FormData)=>void) {
    event.preventDefault()
    submit(new FormData(event.currentTarget))
  }
  return <div className="detail"><button className="text-button" onClick={back}><ArrowLeft size={17}/> All matches</button>
    <div className="panel"><div className="row"><div><h2>{match.lost.name}</h2><p className="muted">{match.intelligence.method} comparison · {claimant?'Claimant':'Finder'}</p></div><Badge>{match.status}</Badge></div>
    <div className="compare">{[match.lost,match.found].map(item=><div key={item.id}><Photo item={item}/><strong>{item.kind==='lost'?'Lost report':'Found report'}</strong><p className="muted">{item.location} · {when(item.occurred)}</p></div>)}</div></div>
    <section className="panel"><div className="row"><h2>Match evidence</h2><Badge>{match.intelligence.score}/100</Badge></div><p className="muted">Similarity score for comparing reports.</p>
      {Object.entries(match.intelligence.factors).map(([factor,value])=><div className="factor" key={factor}><span>{factor==='time'?'Timestamp':factor}</span>{value===null ? <span className="muted">Unavailable</span> : <><meter value={value} min={0} max={100} aria-label={factor+' similarity'}/><span>{value} · {Math.round(match.intelligence.weights[factor]*100)}% weight</span></>}</div>)}
      <ul className="reasons">{match.intelligence.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul></section>
    <section className="panel"><h2><Fingerprint size={20}/> Ownership and handover</h2>
      <p className="muted">{match.status==='Recovered'?'The finder confirmed that the item was returned.': 'Finder approval is required before scheduling the return.'}</p>
      {match.flagged && <p className="flag"><ShieldCheck size={19}/> Repeated uncertain submissions require careful review.</p>}
      {config.user?.demoRole && match.lost.name==='Forest green insulated bottle' && claimant && match.status==='Verification Pending' &&
        <details className="demo-hints"><summary>Fictional demo answers</summary><p>Engraving: Pine Trail 07. Tape pattern: Yellow chevrons.</p></details>}
      {claimant && match.status==='Potential Match' && <button className="button primary" disabled={busy} onClick={()=>void act('begin',{},'Ownership check started.')}>Start verification</button>}
      {claimant && match.status==='Verification Pending' && <form className="stack" onSubmit={event=>fromForm(event,form=>void act('verify',{answers:match.questions.map((_,i)=>String(form.get('answer'+i)))},'Answers submitted.'))}>
        <p className="muted">{match.remainingAttempts} attempts remaining</p>{match.questions.map((question,i)=><label key={i}>{question}<input name={'answer'+i} required minLength={2} maxLength={180} autoComplete="off"/></label>)}<button className="button primary" disabled={busy||!match.remainingAttempts}>Submit answers</button></form>}
      {claimant && ['Verified','Manual Review'].includes(match.status) && <p>Waiting for the finder to review this claim.</p>}
      {!claimant && match.review && ['Verified','Manual Review'].includes(match.status) && <ul className="messages">{match.review.answers.map((answer,i)=><li key={i}><strong>{match.questions[i]}</strong><p>{answer}</p><span className="muted">{({exact:'Exact match',semantic:'Gemini found a semantic match',uncertain:'Requires your judgment'} as Record<string,string>)[match.review?.checks[i] || 'uncertain']}</span></li>)}</ul>}
      {!claimant && ['Verified','Manual Review'].includes(match.status) && <div className="actions">
        <button className="button primary" disabled={busy} onClick={()=>{if(window.confirm('Approve this claim for a public handover?'))void act('approve',{},'Claim approved.')}}>Approve claim</button>
        <button className="button light" disabled={busy} onClick={()=>{if(window.confirm('Reject and close this claim?'))void act('reject',{},'Claim rejected.')}}>Reject claim</button>
        {match.status==='Manual Review'&&match.remainingAttempts>0&&<button className="button light" disabled={busy} onClick={()=>void act('retry',{},'Another attempt is available.')}>Allow another attempt</button>}</div>}
      {!claimant && ['Approved','Handover Scheduled'].includes(match.status) && <form className="fields schedule" onSubmit={event=>fromForm(event,form=>void act('schedule',{location:form.get('location'),when:new Date(String(form.get('when'))).toISOString()},'Handover scheduled.'))}>
        <p className="muted wide">Suggested meeting point is the staff desk at {recommended} during opening hours.</p>
        <label>Public meeting place<select name="location" defaultValue={match.meeting?.location || recommended}>{config.handoverLocations.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Meeting date and time<input name="when" type="datetime-local" required/></label><button className="button primary" disabled={busy}>{match.meeting?'Reschedule handover':'Schedule handover'}</button></form>}
      {match.meeting && <p className="compact"><MapPin size={17}/> {match.meeting.location} · {when(match.meeting.when)}</p>}
      {match.status==='Handover Scheduled' && (claimant ? <div className="stack"><p className="muted">Generate this code at handover and show it to the finder in person. It expires in 15 minutes.</p>
        <button className="button light" disabled={busy} onClick={async()=>{const result=await act('code');if(result?.code&&result.expires)setCode({code:result.code,expires:result.expires})}}>Generate recovery code</button>
        {code && <output className="code" aria-live="polite">{code.code}<span>Expires {when(code.expires)}</span></output>}</div> :
        <form className="stack" onSubmit={event=>fromForm(event,form=>{if(window.confirm('Confirm that you returned the item?')) void act('confirm',{code:form.get('code')},'Item marked recovered.')})}>
          <label>Recovery code from claimant<input name="code" pattern="[A-Fa-f0-9]{10}" required autoComplete="off" maxLength={10}/></label><button className="button primary" disabled={busy}>Confirm returned</button></form>)}
    </section>
    {activeClaim.includes(match.status) && <section className="panel"><h2>Private conversation</h2>
      {match.messages.length ? <ul className="messages">{match.messages.map(message=><li key={message.id}><strong>{message.role===match.role?'You':message.role==='finder'?'Finder':'Claimant'}</strong> <span className="muted">{when(message.at)}</span><p>{message.text}</p></li>)}</ul>:<p className="muted">Use this conversation to arrange the return. Keep personal contact details private.</p>}
      <form className="stack" onSubmit={event=>{const target=event.currentTarget;fromForm(event,async form=>{if(await act('message',{text:form.get('message')},'Message sent.'))target.reset()})}}><label>Message<textarea name="message" maxLength={450} required rows={2}/></label><button className="button light" disabled={busy}>Send message</button></form>
    </section>}
    <section className="panel"><h2>Recovery timeline</h2><ActivityList events={match.events}/></section>
  </div>
}

function App(){
  const [config,setConfig]=useState<Config>()
  const [data,setData]=useState<Data>(empty)
  const [page,setPage]=useState<Page>(initialPage)
  const [selected,setSelected]=useState('')
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const generation=useRef(0)
  const pending=useRef(false)
  const title=useRef<HTMLHeadingElement>(null)
  const refresh=useCallback(async()=>{
    const current=++generation.current
    const config=await api<Config>('/config')
    const data=config.user ? await api<Data>('/data') : empty
    if(current===generation.current){setConfig(config);setData(data)}
  },[])
  useEffect(()=>{
    void refresh().catch(failure=>setError(failure.message))
    const handle=setInterval(()=>{if(!pending.current)void refresh().catch(()=>{})},10_000)
    const onHash=()=>{setPage(initialPage());setSelected('')}
    window.addEventListener('hashchange',onHash)
    return ()=>{clearInterval(handle);window.removeEventListener('hashchange',onHash)}
  },[refresh])
  function go(next:Page) {
    history.pushState(null,'','#'+next)
    setSelected('')
    setPage(next)
    requestAnimationFrame(()=>title.current?.focus())
  }
  const open=(id:string)=>{go('matches');setSelected(id)}
  const run:Run=async(action,message)=>{
    if(pending.current)return undefined
    pending.current=true;generation.current++;setNotice('');setError('');setBusy(true)
    try {const result=await action();await refresh();if(message)setNotice(message);return result}
    catch(failure){setError(failure instanceof Error ? failure.message : 'Request failed.');return undefined}
    finally{pending.current=false;setBusy(false)}
  }
  async function login(id:string,seed=false){
    const result=await run(async()=>{await post('/session',{demoId:id});if(seed)await post('/demo/seed');return true},seed?'Demo reports are ready.':undefined)
    if(result)go('dashboard')
  }
  const unread=data.notifications.filter(note=>!note.read).length
  const activeMatch=data.matches.find(match=>match.id===selected)
  const retry=(id:string)=>void run(()=>post('/reports/'+id+'/retry'),'Analysis checked.')
  const statuses=<div className="feedback"><div role="status">{notice}</div>{error&&<div className="error" role="alert">{error}</div>}</div>
  if(!config)return <main className="loading"><Brand/>{statuses}{!error&&<p role="status">Opening workspace…</p>}{error&&<button className="button light" onClick={()=>void run(refresh)}>Try again</button>}</main>
  if(!config.user)return <>{statuses}<Landing config={config} login={login} run={run} busy={busy}/></>
  const user=config.user
  const counts=[
    {label:'Lost reports',count:data.items.filter(item=>item.kind==='lost').length,Icon:Search},
    {label:'Found reports',count:data.items.filter(item=>item.kind==='found').length,Icon:Box},
    {label:'Your matches',count:data.matches.length,Icon:ScanLine},
    {label:'Your recoveries',count:data.matches.filter(match=>match.status==='Recovered').length,Icon:PackageCheck}
  ]
  return <div className="shell"><a href="#main" className="skip" onClick={event=>{event.preventDefault();document.getElementById('main')?.focus()}}>Skip to content</a><aside className="sidebar"><Brand/>
    <nav aria-label="Workspace">{nav.map(({key,label,Icon})=><button key={key} className={page===key?'active':''} aria-current={page===key?'page':undefined} onClick={()=>go(key)}><Icon size={19}/><span>{label}</span>{key==='notifications'&&unread>0&&<b>{unread}</b>}</button>)}</nav>
    <div className="sidebar-foot">{user.demoRole&&<label>Demo identity<select aria-label="Demo identity" disabled={busy} value={user.demoRole} onChange={event=>void login(event.target.value)}>{config.demoUsers.map(profile=><option key={profile.id} value={profile.id}>{profile.name} · {profile.role}</option>)}</select></label>}
      <button className="text-button" disabled={busy} onClick={()=>void run(()=>post('/logout'))}><LogOut size={17}/> Sign out</button></div>
  </aside><div className="workspace"><header className="topbar"><span><Compass size={17}/> Lost & found workspace</span><span className="user"><span className="avatar">{user.name.split(' ').map(value=>value[0]).slice(0,2).join('').toUpperCase()}</span>{user.name}</span></header>
  <main id="main" tabIndex={-1} className="workspace-main"><div className="page-title"><div><p className="kicker">{user.demoRole?'DEMO WORKSPACE':'RECLAIMAI WORKSPACE'}</p><h1 ref={title} tabIndex={-1}>{names[page]}</h1></div>{page==='dashboard'&&<button className="button light" onClick={()=>go('activity')}><Activity size={17}/> View activity</button>}</div>
  {statuses}
  {page==='dashboard'&&<>
    <section className="dash-hero"><div><p className="kicker"><ScanLine size={17}/> LOST & FOUND</p><h2>Find what you’ve lost.<br/>Prove what’s yours.</h2><p>Report an item to start comparing evidence.</p><div className="actions"><button className="button primary" onClick={()=>go('lost')}><Plus size={18}/> Report lost item</button><button className="button ghost" onClick={()=>go('found')}><Plus size={18}/> Report found item</button></div></div><div className="dash-radar" aria-hidden="true"><span/><span/><span/><ScanLine size={51}/></div></section>
    <div className="stats">{counts.map(({label,count,Icon})=><article className="panel" key={label}><Icon size={22}/><strong>{count}</strong><span>{label}</span></article>)}</div>
    <div className="dashboard-grid"><section className="panel"><div className="row"><h2>Match radar</h2><button className="text-button" onClick={()=>go('matches')}>All matches <ArrowRight size={15}/></button></div><MatchList matches={data.matches.slice(0,3)} open={open}/></section>
      <section className="panel"><h2><Sparkles size={20}/> Agent status</h2><div className="row status-row"><span>Gemini</span><Badge>{config.gemini.state}</Badge></div><p className="muted">{config.gemini.state==='Fallback'?'Deterministic matching is available.':config.gemini.model}</p><div className="row status-row"><span>Data storage</span><Badge>{config.storage}</Badge></div></section></div>
    {user.demoRole&&<section className="panel demo-panel"><h2><CircleHelp size={20}/> Guided demo</h2><p>Load the fictional bottle reports. As Maya, answer the ownership questions. Switch to Jordan to approve and schedule a meeting. Switch back to Maya for the code, then return as Jordan to confirm.</p><button className="button light" disabled={busy} onClick={()=>void run(()=>post('/demo/seed'),'Demo reports are ready.')}>Load demo reports</button></section>}
  </>}
  {(page==='lost'||page==='found')&&<ReportForm key={page} kind={page} config={config} busy={busy} run={run} done={()=>go('reports')}/>}
  {page==='browse'&&<Browse data={data} config={config} busy={busy} retry={retry}/>}
  {page==='matches'&&(activeMatch ? <MatchDetail key={activeMatch.id+activeMatch.role} match={activeMatch} config={config} run={run} busy={busy} back={()=>setSelected('')}/> : <section className="panel"><h2>Potential matches</h2><MatchList matches={data.matches} open={open}/></section>)}
  {page==='notifications'&&<section className="panel"><div className="row"><h2>Inbox</h2><button className="button light" disabled={busy||!unread} onClick={()=>void run(()=>post('/notifications/read'),'Inbox marked as read.')}><Check size={17}/> Mark all read</button></div>
    {data.notifications.length ? <ul className="match-list">{data.notifications.map(note=><li key={note.id}><button onClick={()=>open(note.matchId)}><span className="match-icon"><Bell size={18}/></span><span><strong>{note.message}</strong><small>{when(note.at)}</small></span>{!note.read&&<Badge>Unread</Badge>}<ChevronRight size={18}/></button></li>)}</ul>:<Empty>You’re all caught up.</Empty>}</section>}
  {page==='reports'&&<><div className="actions report-actions"><button className="button primary" onClick={()=>go('lost')}><Plus size={17}/> Report lost item</button><button className="button light" onClick={()=>go('found')}><Plus size={17}/> Report found item</button></div>
    <ItemGrid items={data.items.filter(item=>item.mine)} emptyLabel="You haven’t filed any reports yet." busy={busy} retry={retry}/><section className="panel history"><h2>Recovery history</h2><MatchList matches={data.matches.filter(match=>match.status==='Recovered')} open={open}/></section></>}
  {page==='activity'&&<section className="panel"><h2>Completed actions</h2><ActivityList events={data.activity}/></section>}
  </main></div></div>
}
createRoot(document.getElementById('root')!).render(<App/>)
