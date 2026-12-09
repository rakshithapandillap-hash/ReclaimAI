import {createServer} from 'node:http'
import {resolve} from 'node:path'
import {createApp} from './app.mjs'

const dev=process.argv.includes('--dev')
const port=Number(process.env.PORT || (dev ? 3000 : 8080))
const app=createApp({env:{...process.env,SERVE_FRONTEND:dev ? 'false' : 'true'}})
const server=createServer(app)
if(dev) {
  const {createServer:createVite}=await import('vite')
  const storage=resolve(process.env.DATA_DIR || '.reclaimai-data').replaceAll('\\','/')
  const deny=['.env','.env.*','*.{crt,pem}','**/.git/**','**/.reclaimai-data/**','**/server/**',storage,storage+'/**']
  const vite=await createVite({server:{middlewareMode:true,hmr:{server},fs:{deny}}})
  app.use(vite.middlewares)
  server.once('close',()=>void vite.close())
}
server.listen(port,'0.0.0.0',()=>console.log(`ReclaimAI listening on http://localhost:${port}`))
process.once('SIGTERM',()=>server.close())
