import request from 'supertest'
import {describe,expect,it} from 'vitest'
import {createVercelHandler} from '../api/dispatch.mjs'
import {createStore} from './store.mjs'

const env={DEMO_MODE:'true',SESSION_SECRET:'vercel-adapter-test-secret-do-not-use',GEMINI_API_KEY:'test-placeholder'}
const origin='https://reclaimai.example'
const hosted=req=>req.set('Host','reclaimai.example').set('X-Forwarded-Proto','https').set('Origin',origin)

describe('Vercel API adapter',()=>{
  it('routes same-origin requests and keeps authenticated sessions valid across handlers',async()=>{
    const store=createStore({STORAGE:'memory'})
    const first=request(createVercelHandler({env,store}))
    const second=request(createVercelHandler({env,store}))

    await hosted(first.get('/api/dispatch?__reclaim_path=health')).expect(200)
    const configuration=await hosted(first.get('/api/dispatch?__reclaim_path=config')).expect(200)
    expect(configuration.body.gemini.configured).toBe(true)
    expect(JSON.stringify(configuration.body)).not.toContain(env.GEMINI_API_KEY)
    await hosted(second.get('/api/data')).expect(401)
    const login=await hosted(first.post('/api/dispatch?__reclaim_path=session')).send({demoId:'demo:maya'}).expect(200)
    const session=login.headers['set-cookie'].find(cookie=>cookie.startsWith('reclaim_session='))
    expect(session).toMatch(/; HttpOnly/)
    expect(session).toMatch(/; Secure/)
    expect(session).toMatch(/; SameSite=Strict/)
    await hosted(second.get('/api/dispatch?__reclaim_path=data')).set('Cookie',session.split(';')[0]).expect(200)
    await hosted(second.get('/api/dispatch?__reclaim_path=matches%2Funknown')).set('Cookie',session.split(';')[0]).expect(404)
    await first.post('/api/session')
      .set('Host','reclaimai.example').set('X-Forwarded-Proto','https').set('Origin','https://another.example')
      .send({demoId:'demo:maya'}).expect(403)
  })

  it('requires durable storage and rejects missing or malformed credentials',()=>{
    expect(()=>createStore({VERCEL:'1',STORAGE:'file'})).toThrow(/STORAGE=firestore/)
    expect(()=>createStore({VERCEL:'1',STORAGE:'memory'})).toThrow(/STORAGE=firestore/)
    expect(()=>createStore({VERCEL:'1',STORAGE:'firestore'})).toThrow(/FIRESTORE_SERVICE_ACCOUNT_JSON/)
    expect(()=>createStore({VERCEL:'1',STORAGE:'firestore',FIRESTORE_SERVICE_ACCOUNT_JSON:'malformed'}))
      .toThrow(/valid service account JSON/)
  })

  it('reports incomplete configuration without exposing credentials',async()=>{
    const app=request(createVercelHandler({env:{STORAGE:'firestore',FIRESTORE_SERVICE_ACCOUNT_JSON:'sensitive-invalid-value'}}))
    const result=await app.get('/api/health').expect(503)
    expect(result.body).toEqual({error:'Service configuration is incomplete.'})
  })
})
