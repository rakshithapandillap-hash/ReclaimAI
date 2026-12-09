import {Firestore} from '@google-cloud/firestore'
import {HttpError} from './agents.mjs'

const empty = () => ({reports:{},matches:{},notifications:[],events:[]})

export function createStore(env = process.env) {
  const cloud = env.STORAGE === 'firestore'
  const db = cloud ? new Firestore({projectId:env.GOOGLE_CLOUD_PROJECT}) : null
  const document = db?.doc('reclaimai/workflow-v1')
  let state = empty()
  const images = new Map()
  return {
    mode: cloud ? 'Firestore' : 'In-memory demo',
    async read() {
      if (!db) return structuredClone(state)
      return (await document.get()).data() ?? empty()
    },
    async change(change) {
      const update = snapshot => {
        const result = change(snapshot)
        if (Buffer.byteLength(JSON.stringify(snapshot)) > 650_000) throw new HttpError(507,'This workspace has reached its storage limit.')
        return result
      }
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
      if (db) await db.doc('reclaimaiImages/'+image.hash).set(image)
      else images.set(image.hash,image)
    },
    async getImage(hash) {
      return db ? (await db.doc('reclaimaiImages/'+hash).get()).data() : images.get(hash)
    }
  }
}
