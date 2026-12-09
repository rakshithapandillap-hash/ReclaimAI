import {Firestore} from '@google-cloud/firestore'
import {mkdir, readFile, rename, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {HttpError} from './agents.mjs'

const empty = () => ({reports:{},matches:{},notifications:[],events:[]})

function firestoreOptions(env) {
  const vercel=env.VERCEL==='1'
  if(!env.FIRESTORE_SERVICE_ACCOUNT_JSON){
    if(vercel)throw new Error('Set FIRESTORE_SERVICE_ACCOUNT_JSON for Firestore on Vercel.')
    return {projectId:env.GOOGLE_CLOUD_PROJECT}
  }
  let account
  try {account=JSON.parse(env.FIRESTORE_SERVICE_ACCOUNT_JSON)}
  catch {throw new Error('FIRESTORE_SERVICE_ACCOUNT_JSON must contain valid service account JSON.')}
  const projectId=env.GOOGLE_CLOUD_PROJECT||account?.project_id
  if(typeof projectId!=='string'||!projectId||typeof account?.client_email!=='string'||
    !account.client_email||typeof account?.private_key!=='string'||!account.private_key.includes('-----BEGIN PRIVATE KEY-----')){
    throw new Error('Firestore needs a project ID, service account email, and private key.')
  }
  return {projectId,credentials:{client_email:account.client_email,private_key:account.private_key},preferRest:true}
}

export function createStore(env = process.env) {
  if(env.VERCEL==='1'&&env.STORAGE!=='firestore')throw new Error('Vercel requires STORAGE=firestore.')
  if (env.K_SERVICE && env.STORAGE === 'file') {
    throw new Error('Cloud Run does not support STORAGE=file for durable data. Use Firestore, or memory for a disposable demo.')
  }
  const cloud = env.STORAGE === 'firestore'
  const local = env.STORAGE === 'file'
  const directory=local ? resolve(env.DATA_DIR || '.reclaimai-data') : null
  const db = cloud ? new Firestore(firestoreOptions(env)) : null
  const document = db?.doc('reclaimai/workflow-v1')
  let state = empty()
  const images = new Map()
  let writes=Promise.resolve()
  const readLocal=async file=>{
    try {return JSON.parse(await readFile(resolve(directory,file),'utf8'))}
    catch(error){if(error.code==='ENOENT')return null;throw error}
  }
  const writeLocal=async(file,data)=>{
    await mkdir(directory,{recursive:true,mode:0o700})
    const target=resolve(directory,file)
    await writeFile(target+'.tmp',JSON.stringify(data),{mode:0o600})
    await rename(target+'.tmp',target)
  }
  const serialize=work=>{
    const pending=writes.then(work)
    writes=pending.catch(()=>{})
    return pending
  }
  return {
    mode: cloud ? 'Firestore' : local ? 'Local file' : 'In-memory demo',
    async read() {
      if (local) {await writes;return await readLocal('workflow.json') ?? empty()}
      if (!db) return structuredClone(state)
      return (await document.get()).data() ?? empty()
    },
    async change(change) {
      const update = snapshot => {
        const result = change(snapshot)
        if (Buffer.byteLength(JSON.stringify(snapshot)) > 650_000) throw new HttpError(507,'This workspace has reached its storage limit.')
        return result
      }
      if(local) return serialize(async()=>{
        const next=await readLocal('workflow.json') ?? empty()
        const result=update(next)
        await writeLocal('workflow.json',next)
        return result
      })
      if (!db) {
        const next = structuredClone(state)
        const result = update(next)
        state = next
        return result
      }
      return db.runTransaction(async transaction => {
        const next = (await transaction.get(document)).data() ?? empty()
        const result = update(next)
        transaction.set(document,next)
        return result
      })
    },
    async putImage(image) {
      if (local) await serialize(()=>writeLocal(image.hash+'.json',image))
      else if (db) await db.doc('reclaimaiImages/'+image.hash).set(image)
      else images.set(image.hash,image)
    },
    async getImage(hash) {
      if(local) return readLocal(hash+'.json')
      return db ? (await db.doc('reclaimaiImages/'+hash).get()).data() : images.get(hash)
    }
  }
}
