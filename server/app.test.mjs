import {randomUUID} from 'node:crypto'
import {mkdtemp,rmdir,unlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import request from 'supertest'
import sharp from 'sharp'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import {createApp} from './app.mjs'
import {createGemini,prepareImage,reviewAnswers,scoreMatch} from './agents.mjs'
import {demoPhoto} from './demo.mjs'

const date = '2025-01-01T10:00:00.000Z'
const later = '2025-01-01T11:00:00.000Z'
const secret = 'test-only-secret-which-is-never-used-in-production'
const traits = {name:'Green insulated bottle',category:'Accessories',color:'Green',description:'Forest green insulated bottle with a black twist lid.',features:'black twist lid',location:'Central Library'}
const foundPhoto=await demoPhoto(true)
it('rejects local file persistence in Cloud Run instead of silently using memory',()=>{
  expect(()=>createApp({env:{K_SERVICE:'reclaimai',DEMO_MODE:'true',STORAGE:'file'}})).toThrow(/Use Firestore/)
})
const report = (kind,overrides={}) => ({...traits,requestId:randomUUID(),kind,occurred:kind==='lost'?date:later,photo:kind==='found'?foundPhoto:undefined,clues:kind==='lost'?[]:[
  {question:'Engraving or label',answer:'Pine Trail 07'},{question:'Mark or pattern',answer:'Yellow chevrons'}
],...overrides})
const action = (agent,id,action,extra={}) => agent.post('/api/matches/'+id).send({action,...extra})
const signin = async (agent,demoId,space) => {
  const response=await agent.post('/api/session').set('Cookie',space||'').send({demoId}).expect(200)
  return response.headers['set-cookie'].find(cookie=>cookie.startsWith('reclaim_demo=')).split(';')[0]
}
const data = async agent => (await agent.get('/api/data').expect(200)).body

it('loads six reports of each kind once per demo, with one analyzed pair and isolated images',async()=>{
  const ai={status:()=>({configured:true,state:'Active'}),vision:vi.fn().mockResolvedValue(null),
    compare:vi.fn().mockResolvedValue({visual:95,description:94})}
  const app=createApp({ai,env:{DEMO_MODE:'true',SESSION_SECRET:secret,SERVE_FRONTEND:'false'}})
  const maya=request.agent(app),outsider=request.agent(app)
  await signin(maya,'demo:maya')
  const first=await maya.post('/api/demo/seed').send({}).expect(200)
  expect(first.body).toMatchObject({lost:6,found:6})
  await maya.post('/api/demo/seed').send({}).expect(200)
  const {items,matches,notifications}=await data(maya)
  expect(items.filter(item=>item.kind==='lost')).toHaveLength(6)
  expect(items.filter(item=>item.kind==='found')).toHaveLength(6)
  expect(items.every(item=>item.image&&item.description&&item.occurred&&item.location)).toBe(true)
  expect(matches.map(match=>match.status).sort()).toEqual(['Potential Match','Recovered','Verification Pending','Verified'])
  expect(matches.find(match=>match.demoFixture).intelligence.method).toBe('Gemini-assisted')
  expect(matches.filter(match=>!match.demoFixture).every(match=>match.intelligence.method==='Deterministic')).toBe(true)
  expect(notifications).toHaveLength(4)
  expect(ai.vision).toHaveBeenCalledTimes(2)
  expect(ai.compare).toHaveBeenCalledTimes(1)
  const sample=items.find(item=>item.name==='Navy wireless headphones')
  await maya.get(sample.image).expect(200).expect('Content-Type',/image\/webp/)
  await signin(outsider,'demo:maya')
  expect((await data(outsider)).items).toEqual([])
  await outsider.get(sample.image).expect(404)
})

describe('ReclaimAI API',()=>{
  let app, maya, jordan, outsider, time
  beforeEach(async()=>{
    time=Date.parse('2025-01-02T10:00:00Z')
    app=createApp({env:{DEMO_MODE:'true',SESSION_SECRET:secret,SERVE_FRONTEND:'false'},now:()=>time})
    maya=request.agent(app);jordan=request.agent(app);outsider=request.agent(app)
    const space=await signin(maya,'demo:maya')
    await signin(jordan,'demo:jordan',space)
    await signin(outsider,'demo:maya')
  })
  async function makePair(){
    await maya.post('/api/reports').send(report('lost')).expect(201)
    await jordan.post('/api/reports').send(report('found')).expect(201)
    return (await data(maya)).matches[0].id
  }
  it('requires a session, validates inputs, and rejects cross-origin writes',async()=>{
    await request(app).get('/api/data').expect(401)
    await jordan.post('/api/reports').send(report('found',{clues:[]})).expect(400)
    await maya.post('/api/reports').send(report('lost',{name:''})).expect(400)
    await maya.post('/api/reports').set('Origin','https://external.invalid').send(report('lost')).expect(403)
  })
  it('validates and serves image bytes only inside the signed-in workspace',async()=>{
    await maya.post('/api/reports').send(report('lost',{photo:'data:image/png;base64,ZmFrZQ=='})).expect(400)
    await maya.post('/api/reports').send(report('lost',{photo:'data:image/png;base64,'+'A'.repeat(2_680_000)})).expect(400)
    const png=await sharp({create:{width:20,height:20,channels:3,background:'#24745d'}}).png().toBuffer()
    const photo='data:image/png;base64,'+png.toString('base64')
    const res=await maya.post('/api/reports').send(report('lost',{photo})).expect(201)
    await jordan.get(res.body.image).expect('Content-Type',/image\/webp/).expect(200)
    await outsider.get(res.body.image).expect(404)
  })
  it('creates a single match and notification per owner even when a report request is repeated',async()=>{
    const item=report('found')
    await maya.post('/api/reports').send(report('lost')).expect(201)
    await Promise.all([jordan.post('/api/reports').send(item).expect(201),jordan.post('/api/reports').send(item).expect(201)])
    const state=await data(maya)
    expect(state.items).toHaveLength(2)
    expect(state.matches).toHaveLength(1)
    expect(state.notifications).toHaveLength(1)
    expect((await data(jordan)).notifications).toHaveLength(1)
    expect(state.matches[0].intelligence.factors.visual).toBeNull()
    expect(JSON.stringify(state)).not.toContain('Pine Trail 07')
    expect((await data(outsider)).items).toHaveLength(0)
    await maya.post('/api/notifications/read').send({}).expect(200)
    expect((await data(maya)).notifications[0].read).toBe(true)
  })
  it('requires finder approval, supports private messages, and rejects expired or reused codes',async()=>{
    const id=await makePair()
    await outsider.get('/api/matches/'+id).expect(404)
    await action(jordan,id,'begin').expect(403)
    await action(maya,id,'begin').expect(200)
    await action(maya,id,'message',{text:'Can we meet at the library desk?'}).expect(200)
    expect((await data(jordan)).matches[0].messages[0].text).toContain('library desk')
    await action(maya,id,'verify',{answers:['pine trail 07','yellow chevrons']}).expect(200)
    const verified=(await data(maya)).matches[0]
    expect(verified.status).toBe('Verified')
    expect(verified.review).toBeNull()
    await action(jordan,id,'schedule',{location:'Central Library',when:new Date(time+3600_000).toISOString()}).expect(409)
    await action(maya,id,'approve').expect(403)
    await action(jordan,id,'approve').expect(200)
    await action(jordan,id,'schedule',{location:'Central Library',when:new Date(time+3600_000).toISOString()}).expect(200)
    await action(jordan,id,'code').expect(403)
    const first=(await action(maya,id,'code').expect(200)).body.code
    expect(JSON.stringify(await data(jordan))).not.toContain(first)
    time+=16*60_000
    await action(jordan,id,'confirm',{code:first}).expect(409)
    const second=(await action(maya,id,'code').expect(200)).body.code
    await action(jordan,id,'confirm',{code:second==='0000000000'?'0000000001':'0000000000'}).expect(400)
    const competing=await Promise.all([action(jordan,id,'confirm',{code:second}),action(jordan,id,'confirm',{code:second})])
    expect(competing.map(response=>response.status).sort()).toEqual([200,409])
    await action(jordan,id,'confirm',{code:second}).expect(409)
    expect((await data(maya)).items.every(item=>item.state==='Recovered')).toBe(true)
  })
  it('sends uncertain answers to the finder and enforces the attempt cap',async()=>{
    const id=await makePair()
    await action(maya,id,'begin').expect(200)
    for (let i=0;i<3;i++) {
      await action(maya,id,'verify',{answers:['unrelated','random answer']}).expect(200)
      if(i<2) await action(jordan,id,'retry').expect(200)
    }
    await action(jordan,id,'retry').expect(409)
    const match=(await data(jordan)).matches[0]
    expect(match).toMatchObject({status:'Manual Review',flagged:true,attempts:3})
    expect(match.review.answers).toEqual(['unrelated','random answer'])
    expect(JSON.stringify(match)).not.toContain('Pine Trail 07')
    await action(jordan,id,'reject').expect(200)
    expect((await data(maya)).matches[0].status).toBe('Rejected')
    await maya.post('/api/reports').send(report('lost')).expect(201)
    const [replacement]=(await data(maya)).matches.filter(match=>match.id!==id)
    await action(maya,replacement.id,'begin').expect(200)
    await action(maya,replacement.id,'verify',{answers:['random','attempt']}).expect(429)
  })
  it('automatically matches reports when the finder submits first',async()=>{
    await jordan.post('/api/reports').send(report('found')).expect(201)
    await maya.post('/api/reports').send(report('lost')).expect(201)
    expect((await data(jordan)).matches).toHaveLength(1)
  })
  it('authorizes edits, closes stale matches, reruns matching, and accepts withdrawal',async()=>{
    const id=await makePair()
    const original=(await data(maya)).items.find(item=>item.mine)
    const update=report('lost',{revision:0,description:'Forest green insulated bottle with black twist lid beside the library desk.'})
    await jordan.patch('/api/reports/'+original.id).send(update).expect(404)
    await maya.patch('/api/reports/'+original.id).send(update).expect(200)
    await maya.patch('/api/reports/'+original.id).send(update).expect(409)
    expect((await maya.get('/api/matches/'+id)).body.status).toBe('Closed')
    expect((await data(maya)).matches.some(match=>match.status==='Potential Match')).toBe(true)
    await maya.post('/api/reports/'+original.id+'/withdraw').send({}).expect(200)
    expect((await data(jordan)).items.some(item=>item.id===original.id)).toBe(false)
  })
  it('rejects an unrelated item even when location and timestamp are compatible',async()=>{
    await maya.post('/api/reports').send(report('lost')).expect(201)
    await jordan.post('/api/reports').send(report('found',{
      name:'Canvas wall clock',description:'An analog wall clock with purple numerals.',color:'Purple',features:'Roman numerals'
    })).expect(201)
    expect((await data(maya)).matches).toHaveLength(0)
  })
})

describe('Registered account sessions',()=>{
  it('validates registration, rejects duplicate email, requires credentials and expires or revokes sessions',async()=>{
    let time=Date.now()
    const app=createApp({env:{DEMO_MODE:'true',LOCAL_AUTH:'true',SESSION_SECRET:secret,SERVE_FRONTEND:'false'},now:()=>time})
    const agent=request.agent(app)
    const profile={name:'Jane Example',email:'jane@example.test',password:'ExamplePassword123',confirmation:'ExamplePassword123'}
    await agent.post('/api/register').send({...profile,confirmation:'incorrect'}).expect(400)
    const signup=await agent.post('/api/register').send(profile).expect(200)
    const token=signup.headers['set-cookie'].find(cookie=>cookie.startsWith('reclaim_account=')&&!cookie.startsWith('reclaim_account=;')).split(';')[0]
    expect((await agent.get('/api/config').expect(200)).body.user).toMatchObject({name:profile.name,email:profile.email})
    await agent.post('/api/register').send({...profile,email:'JANE@example.test'}).expect(409)
    await agent.post('/api/logout').send({}).expect(200)
    await request(app).get('/api/data').set('Cookie',token).expect(401)
    await agent.post('/api/session').send({...profile,password:'incorrect'}).expect(401)
    await agent.post('/api/session').send(profile).expect(200)
    let next=await agent.post('/api/reports').send(report('lost')).expect(201)
    const demo=request.agent(app)
    await signin(demo,'demo:maya')
    expect((await data(demo)).items.some(item=>item.id===next.body.id)).toBe(false)
    time+=3600_001
    await agent.get('/api/data').expect(401)
  })
  it('preserves accounts and reports across new local storage instances',async()=>{
    const directory=await mkdtemp(join(tmpdir(),'reclaimai-test-'))
    const env={DEMO_MODE:'true',STORAGE:'file',DATA_DIR:directory,SESSION_SECRET:secret,SERVE_FRONTEND:'false'}
    const credentials={email:'case@example.test',password:'ExamplePassword123'}
    try{
      const first=request.agent(createApp({env}))
      await first.post('/api/register').send({...credentials,name:'Case Example',confirmation:credentials.password}).expect(200)
      const record=await first.post('/api/reports').send(report('lost')).expect(201)
      const next=request.agent(createApp({env}))
      await next.post('/api/session').send(credentials).expect(200)
      expect((await data(next)).items).toContainEqual(expect.objectContaining({id:record.body.id,mine:true}))
    }finally{
      for(const file of ['workflow.json','workflow.json.tmp']){
        await unlink(join(directory,file)).catch(error=>{if(error.code!=='ENOENT')throw error})
      }
      await rmdir(directory)
    }
  })
})

describe('Matching and Gemini adapter',()=>{
  it('recognizes paraphrases locally without sending a registered claim to Gemini',async()=>{
    const verify=vi.fn()
    const result=await reviewAnswers({verify},report('found'),['Pine Trail 07','yellow V-shaped stripes'])
    expect(result).toEqual({status:'Manual Review',checks:['exact','semantic-local']})
    expect(verify).not.toHaveBeenCalled()
  })
  it('redistributes unavailable signals, and rewards nearby compatible reports',()=>{
    const lost=report('lost'),found=report('found')
    const near=scoreMatch(lost,found)
    const far=scoreMatch(lost,{...found,location:'North Gate',occurred:'2025-01-01T01:00:00Z'})
    expect(near.weights.visual).toBeUndefined()
    expect(Object.values(near.weights).reduce((sum,n)=>sum+n,0)).toBeCloseTo(1)
    expect(near.factors.location).toBeGreaterThan(far.factors.location)
    expect(near.factors.time).toBeGreaterThan(far.factors.time)
    expect(near.score).toBeGreaterThan(far.score)
  })
  it('compares real normalized image data and validated semantic scores',async()=>{
    const png=await sharp({create:{width:20,height:20,channels:3,background:'#24745d'}}).png().toBuffer()
    const image=await prepareImage('data:image/png;base64,'+png.toString('base64'))
    const lost={...report('lost'),image},found={...report('found'),image}
    expect(scoreMatch(lost,found).factors.visual).toBe(100)
    const mock=vi.fn().mockResolvedValue({text:'{"visual":88,"description":92}'})
    const ai=createGemini({},{models:{generateContent:mock}})
    expect(scoreMatch(lost,found,await ai.compare(lost,found))).toMatchObject({method:'Gemini-assisted',factors:{visual:88,description:92}})
    expect(mock.mock.calls[0][0].contents[0].parts).toHaveLength(3)
  })
  it('caches image analysis and cools down on quota exhaustion',async()=>{
    const image={hash:'id',mime:'image/webp',data:'test'}
    const mock=vi.fn().mockResolvedValueOnce({text:'{"category":"Bags","color":"Green","shape":"Round","markings":"None","description":"Green tote"}'})
      .mockRejectedValueOnce({status:429})
    const ai=createGemini({},{models:{generateContent:mock}})
    const [a,b]=await Promise.all([ai.vision(image),ai.vision(image)])
    expect(a).toEqual(b)
    expect(a.category).toBe('Bags')
    expect(mock).toHaveBeenCalledTimes(1)
    expect(await ai.verify('Pine Trail','Another string')).toBeNull()
    expect(await ai.compare(report('lost'),report('found'))).toBeNull()
    expect(ai.status().state).toBe('Fallback')
    expect(mock).toHaveBeenCalledTimes(2)
  })
  it('rejects malformed model scores and retries transient server errors once',async()=>{
    const mock=vi.fn().mockRejectedValueOnce({status:502}).mockResolvedValueOnce({text:'{"visual":999,"description":70}'})
    const ai=createGemini({},{models:{generateContent:mock}})
    expect(await ai.compare(report('lost'),report('found'))).toBeNull()
    expect(mock).toHaveBeenCalledTimes(2)
    expect(ai.status().state).toBe('Fallback')
  })
  it('uses a fallback model on quota exhaustion and generates questions without expected answers in prompts',async()=>{
    const mock=vi.fn().mockRejectedValueOnce({status:429}).mockResolvedValueOnce({text:'{"questions":["What was printed on the hidden label?","Which hidden pattern can you identify?"]}'})
    const ai=createGemini({GEMINI_MODEL:'gemini-3.5-flash-lite',GEMINI_FALLBACK_MODEL:'gemini-3.1-flash-lite'},{models:{generateContent:mock}})
    expect((await ai.questions(report('found'))).method).toBe('Gemini')
    expect(mock.mock.calls.map(([request])=>request.model)).toEqual(['gemini-3.5-flash-lite','gemini-3.1-flash-lite'])
    expect(JSON.stringify(mock.mock.calls)).not.toContain('Pine Trail 07')
    expect(JSON.stringify(mock.mock.calls)).not.toContain('Yellow chevrons')
  })
})
