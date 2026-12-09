import {createHash, randomBytes, scrypt as derive, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {z} from 'zod'
import {HttpError} from './agents.mjs'

const scrypt=promisify(derive)
const email=z.string().trim().toLowerCase().email().max(220)
const password=z.string().min(12,'Use at least 12 characters.').max(128)
  .regex(/\p{L}/u,'Include a letter.').regex(/\p{N}/u,'Include a number.')
const registration=z.object({
  name:z.string().trim().min(2).max(80).regex(/^[^\p{C}]+$/u),
  email,password,confirmation:z.string().max(128)
}).refine(value=>value.password===value.confirmation,{path:['confirmation'],message:'Passwords must match.'})
const credentials=z.object({email,password:z.string().min(1).max(128)})
const hashKey=value=>createHash('sha256').update(value).digest('hex')
const options={N:32768,r:8,p:2,maxmem:64*1024*1024}
const deriveKey=(password,salt)=>scrypt(password,salt,64,options)

export function createAccounts({env,store,now}) {
  const firebase=Boolean(env.FIREBASE_API_KEY)
  const local=!firebase && (store.mode!=='In-memory demo'||(!env.K_SERVICE&&env.LOCAL_AUTH==='true'))
  const enabled=local || firebase
  const canRegister=local || (firebase && store.mode!=='In-memory demo')
  async function firebaseAuth(method,input) {
    const response=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+method+'?key='+encodeURIComponent(env.FIREBASE_API_KEY),{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:input.email,password:input.password,returnSecureToken:true}),
      signal:AbortSignal.timeout(8000)
    }).catch(()=>null)
    if (!response || response.status>=500) throw new HttpError(503,'Sign-in is temporarily unavailable.')
    const result=await response.json()
    if(method==='signUp'&&result.error?.message==='EMAIL_EXISTS') throw new HttpError(409,'An account already uses this email.')
    if(!response.ok||typeof result.localId!=='string') throw new HttpError(method==='signUp'?400:401,method==='signUp'?'Account registration could not be completed.':'The email or password could not be verified.')
    return result.localId
  }
  async function register(body){
    if(!canRegister)throw new HttpError(403,'Registration requires persistent account storage.')
    const input=registration.parse(body)
    const key=hashKey(input.email)
    const user=firebase ? {id:'firebase:'+await firebaseAuth('signUp',input),name:input.name,email:input.email} :
      {id:'account:'+randomBytes(18).toString('hex'),name:input.name,email:input.email}
    const salt=local ? randomBytes(24).toString('hex') : null
    const hash=local ? (await deriveKey(input.password,salt)).toString('hex') : null
    await store.change(state=>{
      state.accounts ||= {}
      if(Object.hasOwn(state.accounts,key))throw new HttpError(409,'An account already uses this email.')
      if(Object.keys(state.accounts).length>=250)throw new HttpError(503,'Registration capacity reached.')
      state.accounts[key]={...user,salt,hash}
    })
    return user
  }
  async function login(body) {
    if(!enabled)throw new HttpError(403,'Authentication is unavailable.')
    const input=credentials.parse(body)
    const account=(await store.read()).accounts?.[hashKey(input.email)]
    if(firebase) {
      const id='firebase:'+await firebaseAuth('signInWithPassword',input)
      return {id,name:account?.id===id ? account.name : input.email.split('@')[0].slice(0,40),email:input.email}
    }
    const actual=await deriveKey(input.password,account?.salt||'000000000000000000000000000000000000000000000000')
    if(!account?.hash||!timingSafeEqual(actual,Buffer.from(account.hash,'hex')))throw new HttpError(401,'The email or password could not be verified.')
    return {id:account.id,name:account.name,email:account.email}
  }
  async function session(user){
    const sid=randomBytes(24).toString('hex')
    await store.change(state=>{
      state.sessions ||= {}
      for(const [key,value] of Object.entries(state.sessions))if(value.expires<=now())delete state.sessions[key]
      const personal=Object.entries(state.sessions).filter(([,value])=>value.user.id===user.id)
      for(const [key] of personal.slice(0,Math.max(0,personal.length-4)))delete state.sessions[key]
      state.sessions[hashKey(sid)]={user,expires:now()+3600_000}
    })
    return sid
  }
  async function resolveSession(sid){
    const found=(await store.read()).sessions?.[hashKey(sid)]
    return found&&found.expires>now() ? found.user : null
  }
  async function revoke(sid){
    await store.change(state=>{if(state.sessions)delete state.sessions[hashKey(sid)]})
  }
  return {enabled,canRegister,firebase,register,login,session,resolveSession,revoke}
}
