import {randomBytes, randomUUID, createHmac, timingSafeEqual} from 'node:crypto'
import {HttpError,prepareImage,shortlist,scoreMatch,reviewAnswers,locations,getQuestions} from './agents.mjs'

const codeLifetime = 15*60_000
const maxAttempts = 3
const inactiveReports=new Set(['Recovered','Withdrawn'])
const inactiveMatches=new Set(['Closed','Rejected','Recovered','Withdrawn'])
const claimInProgress=new Set(['Verification Pending','Verified','Manual Review','Approved','Handover Scheduled'])
const matchKey=(lost,found)=>[lost.id,lost.revision||0,found.id,found.revision||0].join('_')
export const find = (collection,id) => Object.hasOwn(collection,id) ? collection[id] : null
const requireState = (condition,message) => {if (!condition) throw new HttpError(409,message)}
const event = (state,at,users,subject,agent,action) => {
  state.events.push({id:randomUUID(),at,users,subject,agent,action})
  if (state.events.length > 600) state.events.shift()
}
const notice = (state,at,user,matchId,message) => {
  state.notifications.push({id:randomUUID(),at,user,matchId,message,read:false})
  if (state.notifications.length > 600) state.notifications.shift()
}
const reportsFor = (state,match) => [state.reports[match.lostId],state.reports[match.foundId]]
const parties = (state,match) => reportsFor(state,match).map(report => report.owner)
const remainingAttempts = (state,match) => {
  const owner=state.reports[match.lostId].owner
  const used=Object.values(state.matches)
    .filter(other=>other.foundId===match.foundId && state.reports[other.lostId].owner===owner)
    .reduce((sum,other)=>sum+other.attempts,0)
  return Math.max(0,maxAttempts-used)
}
export function authorizedMatch(state,id,user) {
  const match = find(state.matches,id)
  if (!match || !parties(state,match).includes(user)) throw new HttpError(404,'Match not found.')
  return match
}
const requireRole = (state,match,user,index) => {
  if (parties(state,match)[index] !== user) throw new HttpError(403,'This action belongs to the other participant.')
}
function activePair(state,match) {
  requireState(!inactiveMatches.has(match.status)&&reportsFor(state,match).every(report=>!inactiveReports.has(report.state)),'This match is closed.')
}
export const itemView = (report,user) => ({
  id:report.id, kind:report.kind, name:report.name, category:report.category, description:report.description,
  color:report.color,brand:report.brand||'',features:report.features,location:report.location,occurred:report.occurred,revision:report.revision||0,
  created:report.created, state:report.state, mine:report.owner===user, image:report.image ? '/api/images/'+report.id : null
})
export function matchView(state,match,user,now) {
  const [lost,found] = reportsFor(state,match)
  const {id,status,intelligence,questions,attempts,flagged,meeting,messages} = match
  return {id,status,intelligence,questions,questionMethod:match.questionMethod||'Template',attempts,flagged,meeting,messages,
    suggestedHandover:found.meetingPreference||null,demoFixture:found.demoFixture===true,
    remainingAttempts:remainingAttempts(state,match),
    review:found.owner===user ? match.review ?? null : null,
    expired:Boolean(match.code && match.code.expires <= now),
    role:lost.owner===user ? 'claimant' : 'finder',
    lost:itemView(lost,user), found:itemView(found,user),
    events:state.events.filter(event => event.subject===id).map(({id,at,agent,action})=>({id,at,agent,action}))
  }
}
export function createWorkflow({store,ai,secret,now=Date.now,weights}) {
  const stamp = () => new Date(now()).toISOString()
  const digest = (matchId,value) => createHmac('sha256',secret).update(matchId+':'+value).digest('hex')
  const reportId=(owner,key)=>digest(owner,key).slice(0,32)
  const comparisons=new Map()
  const catalogueImages=new Map()
  async function compare(lost,found) {
    const key=matchKey(lost,found)
    const active=comparisons.get(key)
    if (active) return active
    const work=(async()=>{
      const withPhoto = async report => ({...report,image:report.image ? await store.getImage(report.image.hash) : null})
      const [left,right] = await Promise.all([withPhoto(lost),withPhoto(found)])
      const semantic=await ai.compare(left,right)
      const intelligence=scoreMatch(left,right,semantic,weights)
      const qualifies=intelligence.score>=54 && (intelligence.factors.description>=22 || (semantic&&intelligence.factors.visual>=80&&intelligence.factors.description>=12))
      const questions=qualifies ? await ai.questions?.(found) : null
      return {key,lostId:lost.id,foundId:found.id,intelligence,qualifies,questions}
    })()
    comparisons.set(key,work)
    try {return await work}
    finally {comparisons.delete(key)}
  }
  async function analyze(id,user) {
    const initial = await store.change(state => {
      const report = find(state.reports,id)
      if (!report || report.owner !== user) throw new HttpError(404,'Report not found.')
      if (report.state !== 'Reported' && !(report.state==='Analyzing' && now()-report.started > 90_000)) return null
      report.state='Analyzing'
      report.started=now()
      report.analysisId=randomUUID()
      return report
    })
    if (!initial) return
    try {
      const image = initial.image ? await store.getImage(initial.image.hash) : null
      const vision = await ai.vision(image)
      const snapshot=await store.read()
      const filtered=shortlist({...initial,vision},Object.values(snapshot.reports))
        .filter(({lost,found})=>!find(snapshot.matches,matchKey(lost,found))&&
          ((lost.revision||found.revision)||!find(snapshot.matches,lost.id+'_'+found.id)))
      const results=await Promise.all(filtered.map(({lost,found})=>compare(lost,found)))
      await store.change(state => {
        const report = state.reports[id]
        if (report.analysisId !== initial.analysisId || report.state!=='Analyzing') return
        const at = stamp()
        report.vision = vision
        report.state = 'Open'
        delete report.started
        delete report.analysisId
        event(state,at,[user],id,'Vision Detective',vision ? 'Gemini extracted visual attributes.' : image ? 'Prepared photo for deterministic comparison.' : 'No photo was submitted.')
        let created=0
        for (const {key:id,lostId,foundId,intelligence,qualifies,questions} of results) {
          const lost = state.reports[lostId]
          const found = state.reports[foundId]
          if (!qualifies||matchKey(lost,found)!==id||find(state.matches,id)||[lost,found].some(item=>inactiveReports.has(item.state))) continue
          state.matches[id]={id,lostId,foundId,intelligence,status:'Potential Match',questions:questions?.questions||getQuestions(found),questionMethod:questions?.method||'Template',attempts:0,flagged:false,meeting:null,messages:[]}
          for (const item of [lost,found]) {
            if (item.state !== 'Analyzing') item.state='Potential Match'
            notice(state,at,item.owner,id,'Potential match for '+item.name)
          }
          event(state,at,[lost.owner,found.owner],id,'Matching Detective',`${intelligence.method} comparison identified a ${intelligence.score}/100 match.`)
          event(state,at,[lost.owner,found.owner],id,'Ownership Detective',questions?.method==='Gemini'?'Gemini generated ownership questions from clue categories.':'Prepared template questions from the finder’s clue categories.')
          created++
        }
        if (Object.values(state.matches).some(match=>!inactiveMatches.has(match.status)&&(match.lostId===id||match.foundId===id))) report.state='Potential Match'
        event(state,at,[user],id,'Matching Detective',`Checked ${results.length} shortlisted reports and created ${created} new matches.`)
      })
    } catch {
      await store.change(state => {
        const report = state.reports[id]
        if (report.state !== 'Analyzing' || report.analysisId !== initial.analysisId) return
        report.state='Reported'
        event(state,stamp(),[user],id,'Orchestrator','Analysis interrupted. The report is ready to retry.')
      })
    }
  }
  async function revise(id,user,input) {
    const update=Boolean(input)
    const validate=state=>{
      const report=find(state.reports,id)
      if(!report||report.owner!==user)throw new HttpError(404,'Report not found.')
      requireState(!inactiveReports.has(report.state),'This report is closed.')
      if(update)requireState(report.kind===input.kind&&(report.revision||0)===input.revision,'This report changed. Refresh before saving.')
      const matches=Object.values(state.matches).filter(match=>
        (match.lostId===id||match.foundId===id)&&!inactiveMatches.has(match.status))
      if(update)requireState(!matches.some(match=>claimInProgress.has(match.status)),'Editing is unavailable during an active claim. Withdraw the report to cancel it.')
      return {report,matches}
    }
    validate(await store.read())
    const image=update ? await prepareImage(input.photo) : null
    if(image)await store.putImage(image)
    await store.change(state=>{
      const {report,matches}=validate(state)
      if(update){
        const {photo,requestId,revision,clues,...fields}=input
        Object.assign(report,fields,{revision:revision+1,state:'Reported',vision:null})
        delete report.demoFixture
        if(clues.length)report.clues=clues
        if(image)report.image={hash:image.hash,pixels:image.pixels}
      } else report.state='Withdrawn'
      delete report.analysisId
      delete report.started
      const at=stamp()
      for(const match of matches){
        match.status=update?'Closed':'Withdrawn'
        delete match.code
        delete match.pending
        const participants=parties(state,match)
        const other=participants.find(person=>person!==user)
        event(state,at,participants,match.id,'Orchestrator',update?'A revised report closed this match.':'A participant withdrew their report.')
        notice(state,at,other,match.id,update?'A report changed. This match is closed.':'A participant withdrew their report.')
        const counterpart=reportsFor(state,match).find(item=>item.id!==id)
        if(counterpart.state==='Potential Match'&&!Object.values(state.matches).some(candidate=>!inactiveMatches.has(candidate.status)&&(candidate.lostId===counterpart.id||candidate.foundId===counterpart.id)))counterpart.state='Open'
      }
      event(state,at,[user],id,'Orchestrator',update?'Report updated and queued for reanalysis.':'Report withdrawn.')
    })
    if(update)await analyze(id,user)
    return itemView((await store.read()).reports[id],user)
  }
  async function submit(input,user) {
    const {photo,requestId,...fields} = input
    const id = reportId(user,requestId)
    const assertCapacity=state=>{
      const reports=Object.values(state.reports).filter(report=>!report.demoCatalogue)
      if (reports.length >= 160 || reports.filter(report=>report.owner===user).length >= 35) throw new HttpError(429,'Report limit reached for this workspace.')
    }
    const snapshot=await store.read()
    if (!find(snapshot.reports,id)) {
      assertCapacity(snapshot)
      const image = await prepareImage(photo)
      if (image) await store.putImage(image)
      await store.change(state => {
        if (find(state.reports,id)) return
        assertCapacity(state)
        state.reports[id]={...fields,id,owner:user,created:stamp(),state:'Reported',image:image ? {hash:image.hash,pixels:image.pixels} : null,vision:null}
        event(state,stamp(),[user],id,'Orchestrator','Report received and queued for analysis.')
      })
    }
    await analyze(id,user)
    return itemView((await store.read()).reports[id],user)
  }
  async function seedCatalogue(entries,owners,scope) {
    const snapshot=await store.read()
    const missing=entries.map(entry=>({
      entry,owner:owners[entry.kind],id:reportId(owners[entry.kind],entry.key)
    })).filter(record=>!find(snapshot.reports,record.id))
    const created=stamp()
    const prepared=await Promise.all(missing.map(async ({entry,owner,id})=>{
      const {key,hours,photo,...fields}=entry
      if(!catalogueImages.has(key)){
        const pending=(async()=>{
          const image=await prepareImage(await photo())
          await store.putImage(image)
          return {hash:image.hash,pixels:image.pixels}
        })()
        catalogueImages.set(key,pending)
        pending.catch(()=>{if(catalogueImages.get(key)===pending)catalogueImages.delete(key)})
      }
      return {...fields,owner,id,scope,created,occurred:new Date(Date.parse(created)-hours*3600_000).toISOString(),
        demoCatalogue:true,image:await catalogueImages.get(key),state:'Open',vision:null}
    }))
    // Seed browsing examples together. Gemini runs only for the separately submitted guided pair.
    await store.change(state=>{
      for(const report of prepared)if(!find(state.reports,report.id))state.reports[report.id]=report
      const examples=[
        ['headphones','Recovered','The sample headphones were returned to their owner.'],
        ['backpack','Verified','Ownership was verified for the sample backpack.'],
        ['notebook','Verification Pending','An ownership check is pending for the sample notebook.']
      ]
      for(const [key,status,message] of examples){
        const lost=find(state.reports,reportId(owners.lost,key+':lost'))
        const found=find(state.reports,reportId(owners.found,key+':found'))
        if(!lost?.demoCatalogue||!found?.demoCatalogue||lost.scope!==scope||found.scope!==scope)continue
        const id=matchKey(lost,found)
        if(find(state.matches,id)||lost.revision||found.revision||lost.state!=='Open'||found.state!=='Open')continue
        const intelligence=scoreMatch(lost,found,null,weights)
        state.matches[id]={id,lostId:lost.id,foundId:found.id,intelligence,status,questions:getQuestions(found),
          questionMethod:'Template',attempts:0,flagged:false,meeting:null,messages:[]}
        for(const report of [lost,found]){
          report.state=status==='Recovered'?'Recovered':'Potential Match'
          notice(state,created,report.owner,id,message)
        }
        event(state,created,[lost.owner,found.owner],id,'Guided demo',message)
      }
    })
  }
  async function act(id,user,input) {
    const at = stamp()
    const result = await store.change(state => {
      const match = authorizedMatch(state,id,user)
      const [lost,found] = reportsFor(state,match)
      const users = [lost.owner,found.owner]
      const other = users.find(id=>id!==user)
      const log = (agent,action) => event(state,at,users,id,agent,action)
      const notify = message => notice(state,at,other,id,message)
      activePair(state,match)
      switch (input.action) {
        case 'begin':
          requireRole(state,match,user,0)
          requireState(match.status==='Potential Match','This claim has already started.')
          match.status='Verification Pending'
          log('Ownership Detective','Opened private ownership questions.')
          notify('An ownership check has started.')
          break
        case 'verify': {
          requireRole(state,match,user,0)
          requireState(match.status==='Verification Pending','This claim is awaiting a decision or has closed.')
          if (!remainingAttempts(state,match)) throw new HttpError(429,'Verification attempt limit reached for this found item.')
          if (input.answers.length !== match.questions.length) throw new HttpError(400,'Answer every verification question.')
          if (match.pending && now()-match.pending.started < 30_000) throw new HttpError(409,'Answers are already being checked.')
          match.attempts++
          const attemptId = randomUUID()
          match.pending={id:attemptId,started:now()}
          return {clues:found.clues,demoFixture:found.demoFixture===true,attemptId}
        }
        case 'approve':
        case 'reject':
        case 'retry':
          requireRole(state,match,user,1)
          requireState(['Verified','Manual Review'].includes(match.status),'No claim is awaiting review.')
          if (input.action==='approve') match.status='Approved'
          if (input.action==='reject') match.status='Rejected'
          if (input.action==='retry') {
            requireState(match.status==='Manual Review' && remainingAttempts(state,match)>0,'No further attempts are available.')
            match.status='Verification Pending'
          }
          log('Recovery Coordinator','Finder decision: '+match.status+'.')
          notify('Finder updated your claim: '+match.status+'.')
          break
        case 'schedule':
          requireRole(state,match,user,1)
          requireState(['Approved','Handover Scheduled'].includes(match.status),'Approve the claim before scheduling.')
          requireState(Date.parse(input.when)>now(),'Choose a meeting time in the future.')
          match.meeting={location:input.location,when:input.when}
          match.status='Handover Scheduled'
          delete match.code
          log('Recovery Coordinator','Finder scheduled a public handover at '+input.location+'.')
          notify('Your public handover has been scheduled.')
          break
        case 'message':
          requireState(['Verification Pending','Verified','Manual Review','Approved','Handover Scheduled'].includes(match.status),'Messaging is unavailable at this stage.')
          requireState(match.messages.length < 30,'This conversation has reached its message limit.')
          match.messages.push({id:randomUUID(),at,role:user===lost.owner?'claimant':'finder',text:input.text})
          notify('New message about '+lost.name+'.')
          break
        case 'code': {
          requireRole(state,match,user,0)
          requireState(match.status==='Handover Scheduled','Schedule the handover first.')
          if (match.code && now()-match.code.issued < 15_000) throw new HttpError(429,'Wait 15 seconds before issuing a new recovery code.')
          const code=randomBytes(5).toString('hex').toUpperCase()
          match.code={hash:digest(id,code),expires:now()+codeLifetime,issued:now(),failures:0}
          log('Recovery Coordinator','Issued a single-use recovery code to the claimant.')
          return {code,expires:new Date(match.code.expires).toISOString()}
        }
        case 'confirm': {
          requireRole(state,match,user,1)
          requireState(match.status==='Handover Scheduled','This handover cannot be confirmed.')
          requireState(match.code && match.code.expires>now() && match.code.failures<5,'Ask the claimant for a new recovery code.')
          if (!timingSafeEqual(Buffer.from(match.code.hash),Buffer.from(digest(id,input.code.toUpperCase())))) {
            match.code.failures++
            if (match.code.failures===5) log('Recovery Coordinator','Locked a recovery code after repeated incorrect entries.')
            return {wrongCode:true}
          }
          match.status='Recovered'
          lost.state=found.state='Recovered'
          delete match.code
          log('Recovery Coordinator','Finder confirmed handover with a valid single-use code.')
          notify(lost.name+' was marked recovered.')
          for (const competing of Object.values(state.matches)) {
            if (competing.id===id || (competing.lostId!==lost.id && competing.foundId!==found.id) || competing.status==='Rejected') continue
            competing.status='Closed'
            delete competing.code
            delete competing.pending
            const affected = parties(state,competing)
            event(state,at,affected,competing.id,'Recovery Coordinator','Closed because a report was recovered through a different match.')
            for (const person of affected) notice(state,at,person,competing.id,'A competing match closed after item recovery.')
          }
          break
        }
      }
      return null
    })
    if (result?.wrongCode) throw new HttpError(400,'The recovery code was incorrect.')
    if (result?.clues) {
      let review
      try {review=await reviewAnswers(ai,{clues:result.clues,demoFixture:result.demoFixture},input.answers)}
      catch {review={status:'Manual Review',checks:input.answers.map(()=>'uncertain')}}
      await store.change(state=>{
        const match = authorizedMatch(state,id,user)
        if (match.pending?.id!==result.attemptId) return
        const [lost,found] = reportsFor(state,match)
        delete match.pending
        match.status=review.status
        match.review={answers:input.answers,checks:review.checks}
        match.flagged ||= review.checks.includes('uncertain') && match.attempts>=2
        event(state,stamp(),[lost.owner,found.owner],id,'Ownership Detective',review.status==='Verified' ? 'All responses matched. Finder approval is required.' : match.flagged ? 'Repeated uncertain submissions flagged for finder review.' : 'Responses require finder review.')
        notice(state,stamp(),found.owner,id,'A claim is ready for your review.')
      })
    }
    return result?.code ? result : {ok:true}
  }
  return {submit,seedCatalogue,analyze,act,revise}
}

export const meetingOptions = locations.map(location=>location.name)
