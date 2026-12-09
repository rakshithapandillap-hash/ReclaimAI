import {createApp} from '../server/app.mjs'

export function createVercelHandler(options={}) {
  let app
  return (req,res)=>{
    const url=new URL(req.url,'http://reclaimai.invalid')
    // The router supplies this path if the function receives the rewrite destination.
    if(url.pathname==='/api/dispatch'){
      const path=url.searchParams.getAll('__reclaim_path').at(-1) ?? ''
      if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/?$/i.test(path) && path!==''){
        res.writeHead(404,{'Content-Type':'application/json','Cache-Control':'no-store'})
        return res.end(JSON.stringify({error:'API route not found.'}))
      }
      url.pathname='/api/'+path
    }
    url.searchParams.delete('__reclaim_path')
    req.url=url.pathname+url.search
    if(!app){
      try {
        app=createApp({...options,env:{...(options.env||process.env),VERCEL:'1',SERVE_FRONTEND:'false'}})
      } catch {
        console.error('ReclaimAI deployment configuration is incomplete or invalid.')
        res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'})
        return res.end(JSON.stringify({error:'Service configuration is incomplete.'}))
      }
    }
    return app(req,res)
  }
}

export default createVercelHandler()
