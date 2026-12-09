import express from 'express'
import helmet from 'helmet'
import {rateLimit} from 'express-rate-limit'
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {resolve} from 'node:path'
import {z} from 'zod'
import {categories,createGemini,HttpError} from './agents.mjs'
import {createStore} from './store.mjs'
import {createAccounts} from './accounts.mjs'
import {demoCatalogue,demoPhoto} from './demo.mjs'
import {authorizedMatch,createWorkflow,find,itemView,matchView,meetingOptions} from './workflow.mjs'

const text = (min,max) => z.string().trim().min(min).max(max)
const answerText = text(2,180).regex(/[\p{L}\p{N}]/u,'Include at least one letter or number.')
const location = z.enum(meetingOptions)
const handoverLocations = ['Central Library','Student Union','Sports Center']
const date = z.string().datetime({offset:true})
const clue = z.object({question:z.enum(['Engraving or label','Mark or pattern','Sticker or decoration','Hidden accessory','Other private detail']),answer:answerText})
const reportFields = z.object({
  requestId:z.string().uuid(), kind:z.enum(['lost','found']), name:text(3,80),category:z.enum(categories),
  description:text(12,650),color:text(2,70),brand:text(0,80).optional(),features:text(0,230),location,occurred:date,
  clues:z.array(clue).max(4),photo:z.string().max(2_680_000).optional(),
  meetingPreference:location.optional()
})
const checkReport=(report,ctx)=>{
  const creating=report.revision===undefined
  if (report.kind==='found' && (creating||report.clues.length>0) && report.clues.length<2) ctx.addIssue({code:'custom',path:['clues'],message:'Enter two private ownership clues.'})
  if(report.kind==='found'&&creating&&!report.photo)ctx.addIssue({code:'custom',path:['photo'],message:'Add a photograph of the found item.'})
  if (Date.parse(report.occurred)>Date.now()+300_000) ctx.addIssue({code:'custom',path:['occurred'],message:'Item reports must describe a past event.'})
}
const reportSchema=reportFields.superRefine(checkReport)
const editSchema=reportFields.extend({revision:z.number().int().min(0)}).superRefine(checkReport)
const actionSchema = z.discriminatedUnion('action',[
  z.object({action:z.enum(['begin','approve','reject','retry','code'])}),
  z.object({action:z.literal('verify'),answers:z.array(answerText).min(2).max(4)}),
  z.object({action:z.literal('schedule'),location:z.enum(handoverLocations),when:date}),
  z.object({action:z.literal('message'),text:text(1,450)}),
  z.object({action:z.literal('confirm'),code:z.string().regex(/^[A-Fa-f0-9]{10}$/)})
])
const demoUsers = [
  {id:'demo:maya',name:'Maya Chen',role:'Lost item reporter'},
  {id:'demo:jordan',name:'Jordan Reed',role:'Finder'}
]
const scopeDemo = (space,id) => space+':'+id
const demoIds = {lost:'653f5d6b-8607-4218-847a-0d393930ee86',found:'bcc9def9-f49d-4db4-bab4-874accda05a4'}
const safeDate = (hoursAgo,now) => new Date(now-hoursAgo*3600_000).toISOString()
const limiter = (limit,windowMs=60_000,keyGenerator) => rateLimit({limit,windowMs,standardHeaders:'draft-8',legacyHeaders:false,...(keyGenerator && {keyGenerator}),handler:(_req,res)=>res.status(429).json({error:'Too many requests. Please try again shortly.'})})

export function createApp({env=process.env,ai=createGemini(env),store=createStore(env),now=Date.now}={}) {
  const app = express()
  const vercel = env.VERCEL === '1'
  const cloud = Boolean(env.K_SERVICE) || vercel
  const demo = env.DEMO_MODE === 'true' || ((!cloud || vercel) && env.DEMO_MODE !== 'false')
  const secret = env.SESSION_SECRET || randomBytes(32).toString('hex')
  const accounts=createAccounts({env,store,now})
  if ((vercel || (cloud && (!demo || accounts.enabled))) && (!env.SESSION_SECRET || env.SESSION_SECRET.length<32)) {
    throw new Error('Hosted signed sessions require SESSION_SECRET of at least 32 characters.')
  }
  const workflow = createWorkflow({store,ai,secret,now,weights:env.MATCH_WEIGHTS ? z.record(z.string(),z.number().finite().nonnegative()).parse(JSON.parse(env.MATCH_WEIGHTS)) : undefined})
  const sign = payload => createHmac('sha256',secret).update(payload).digest()
  const encode = value => {
    const payload=Buffer.from(JSON.stringify(value)).toString('base64url')
    return payload+'.'+sign(payload).toString('base64url')
  }
  function readCookie(req,name) {
    const token = req.headers.cookie?.split(';').map(value=>value.trim()).find(value=>value.startsWith(name+'='))?.slice(name.length+1)
    if (!token || token.length>1200) return null
    try {
      const [payload,hash] = token.split('.')
      const signature=Buffer.from(hash,'base64url')
      const expected=sign(payload)
      if (expected.length!==signature.length || !timingSafeEqual(expected,signature)) return null
      const value=JSON.parse(Buffer.from(payload,'base64url').toString())
      return value.expires>now() ? value : null
    } catch {return null}
  }
  const cookie = {httpOnly:true, sameSite:'strict', secure:cloud, path:'/'}
  const putCookie = (res,name,claims,ms) => res.cookie(name,encode({...claims,expires:now()+ms}),{...cookie,maxAge:ms})
  app.disable('x-powered-by')
  if (cloud) app.set('trust proxy',1)
  app.use(helmet({contentSecurityPolicy:{directives:{upgradeInsecureRequests:cloud ? [] : null}},strictTransportSecurity:cloud ? undefined : false}))
  app.get('/api/health',(_req,res)=>res.json({ok:true,storage:store.mode}))
  app.use('/api',limiter(220),express.json({limit:'2.8mb'}),async(req,res,next)=>{
    res.set('Cache-Control','no-store')
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      const origin=req.get('origin')
      const expected=env.PUBLIC_ORIGIN || req.protocol+'://'+req.get('host')
      if ((origin && origin!==expected) || req.get('sec-fetch-site')==='cross-site') return next(new HttpError(403,'Cross-site request was rejected.'))
      if (!req.is('application/json')) return next(new HttpError(415,'Use application/json.'))
    }
    req.user=readCookie(req,'reclaim_session')
    const session=readCookie(req,'reclaim_account')
    if(session?.sid) req.user=await accounts.resolveSession(session.sid)
    next()
  })
  const config = req => ({user:req.user ? {name:req.user.name,demoRole:req.user.demoRole,email:req.user.email} : null,
    gemini:ai.status(),locations:meetingOptions,handoverLocations,categories,storage:store.mode,demo,demoUsers:demo ? demoUsers : [],firebase:accounts.firebase,auth:accounts.enabled,registration:accounts.canRegister})
  app.get('/api/config',(req,res)=>res.json(config(req)))
  const retireAccount=async(req,res)=>{
    const session=readCookie(req,'reclaim_account')
    if(session?.sid) await accounts.revoke(session.sid)
    res.clearCookie('reclaim_account',cookie)
  }
  const signIn=async(req,res,user)=>{
    await retireAccount(req,res)
    const sid=await accounts.session(user)
    res.clearCookie('reclaim_session',cookie)
    putCookie(res,'reclaim_account',{sid},3600_000)
    res.json({ok:true})
  }
  app.post('/api/register',limiter(6),async(req,res)=>signIn(req,res,await accounts.register(req.body)))
  app.post('/api/session',limiter(12),async (req,res)=>{
    if (req.body?.demoId !== undefined) {
      if(!demo) throw new HttpError(403,'The guided demo is disabled on this deployment. Sign in with a registered account.')
      const profile=demoUsers.find(user=>user.id===req.body.demoId)
      if (!profile) throw new HttpError(400,'Select a demo identity.')
      await retireAccount(req,res)
      const space=readCookie(req,'reclaim_demo')?.space || randomBytes(12).toString('hex')
      putCookie(res,'reclaim_demo',{space},7*86400_000)
      putCookie(res,'reclaim_session',{id:scopeDemo(space,profile.id),name:profile.name,demoRole:profile.id,space},8*3600_000)
      return res.json({ok:true})
    }
    return signIn(req,res,await accounts.login(req.body))
  })
  app.post('/api/logout',async(req,res)=>{
    await retireAccount(req,res)
    res.clearCookie('reclaim_session',cookie).json({ok:true})
  })
  app.use('/api',(req,_res,next)=>req.user ? next() : next(new HttpError(401,'Sign in to continue.')))
  const visible = (req,report) => req.user.space ? report.scope===req.user.space : report.scope==='firebase'
  app.get('/api/data',async (req,res)=>{
    const state=await store.read()
    const user=req.user.id
    const items=Object.values(state.reports).filter(report=>visible(req,report) && (report.owner===user || !['Reported','Analyzing','Withdrawn'].includes(report.state)))
      .sort((a,b)=>b.created.localeCompare(a.created))
    const matches=Object.values(state.matches).filter(match=>[state.reports[match.lostId].owner,state.reports[match.foundId].owner].includes(user))
    const notifications=state.notifications.filter(note=>note.user===user).reverse()
    const activity=state.events.filter(event=>event.users.includes(user)).slice(-35).reverse().map(({id,at,agent,action})=>({id,at,agent,action}))
    res.json({items:items.map(report=>itemView(report,user)),matches:matches.map(match=>matchView(state,match,user,now())).reverse(),notifications,activity})
  })
  app.post('/api/reports',limiter(18,60_000,req=>req.user.id),async (req,res)=>{
    const input=reportSchema.parse(req.body)
    res.status(201).json(await workflow.submit({...input,scope:req.user.space || 'firebase'},req.user.id))
  })
  app.post('/api/reports/:id/retry',limiter(10,60_000,req=>req.user.id),async (req,res)=>{
    await workflow.analyze(req.params.id,req.user.id)
    res.json({ok:true})
  })
  app.patch('/api/reports/:id',limiter(12,60_000,req=>req.user.id),async(req,res)=>{
    res.json(await workflow.revise(req.params.id,req.user.id,editSchema.parse(req.body)))
  })
  app.post('/api/reports/:id/withdraw',async(req,res)=>{
    res.json(await workflow.revise(req.params.id,req.user.id))
  })
  app.get('/api/images/:id',async (req,res)=>{
    const report=find((await store.read()).reports,req.params.id)
    if (!report?.image || !visible(req,report) || (['Reported','Analyzing','Withdrawn'].includes(report.state) && report.owner!==req.user.id)) throw new HttpError(404,'Image not found.')
    const image=await store.getImage(report.image.hash)
    if (!image) throw new HttpError(404,'Image not found.')
    res.type(image.mime).set('Cache-Control','private, no-cache').send(Buffer.from(image.data,'base64'))
  })
  app.get('/api/matches/:id',async (req,res)=>{
    const state=await store.read()
    res.json(matchView(state,authorizedMatch(state,req.params.id,req.user.id),req.user.id,now()))
  })
  app.post('/api/matches/:id',limiter(24,60_000,req=>req.user.id),async (req,res)=>{
    res.json(await workflow.act(req.params.id,req.user.id,actionSchema.parse(req.body)))
  })
  app.post('/api/notifications/read',async(req,res)=>{
    const user=req.user.id
    await store.change(state=>{for (const note of state.notifications) if (note.user===user) note.read=true})
    res.json({ok:true})
  })
  app.post('/api/demo/seed',limiter(8),async(req,res)=>{
    const space=req.user.space
    if (!demo || !space) throw new HttpError(404,'Demo is unavailable.')
    const owners={lost:scopeDemo(space,demoUsers[0].id),found:scopeDemo(space,demoUsers[1].id)}
    const item={name:'Black water bottle',category:'Bottles',color:'Black',features:'Silver lid',scope:space}
    await workflow.submit({...item,location:'Central Library',description:'Black insulated bottle with a silver screw-on lid. Left by the library reading area.',requestId:demoIds.lost,kind:'lost',occurred:safeDate(3,now()),clues:[],photo:await demoPhoto(false)},owners.lost)
    await workflow.submit({...item,demoFixture:true,location:'Library Entrance',description:'Dark reusable flask with a brushed silver cap. Picked it up by the library doors.',requestId:demoIds.found,kind:'found',occurred:safeDate(3-20/60,now()),photo:await demoPhoto(true),clues:[
      {type:'Engraving or label',question:'What is engraved underneath the bottle?',answer:'Pine Trail 07'},
      {type:'Mark or pattern',question:'What pattern is on the tape inside the lid?',answer:'Yellow chevrons'}
    ]},owners.found)
    await workflow.seedCatalogue(demoCatalogue(),owners,space)
    res.json({ok:true,lost:6,found:6})
  })
  app.use('/api',(_req,_res,next)=>next(new HttpError(404,'API route not found.')))
  if (env.SERVE_FRONTEND!=='false') {
    app.use(express.static(resolve('dist')))
    app.get(/.*/,(_req,res)=>res.sendFile(resolve('dist/index.html')))
  }
  app.use((error,_req,res,_next)=>{
    const status=error instanceof z.ZodError ? 400 : error.status || 500
    if (status>=500 && status!==507) console.error('Request failed:',error.name,error.code ?? '')
    const message=error instanceof z.ZodError ? error.issues.map(issue=>issue.path.join('.')+' '+issue.message).join(' · ') :
      error instanceof HttpError ? error.message : status===413 ? 'Upload is too large.' : status===400 ? 'Malformed JSON.' : 'Something went wrong. Try again.'
    res.status(status).json({error:message})
  })
  return app
}
