import {createGemini,prepareImage,scoreMatch} from './agents.mjs'
import {demoPhoto} from './demo.mjs'

async function run(){
  if(!process.env.GEMINI_API_KEY) throw new Error('Set GEMINI_API_KEY before running the live smoke test.')
  const ai=createGemini()
  const configured=[
    process.env.GEMINI_MODEL||'gemini-3.5-flash-lite',
    process.env.GEMINI_FALLBACK_MODEL||'gemini-3.1-flash-lite'
  ]
  const supported=await ai.listModels().catch(()=>[])
  if(!configured.every(model=>supported.includes('models/'+model))){
    throw new Error('The authenticated listing did not return every configured model.')
  }
  console.log('Authenticated model listing:',supported.join(', '))
  const image=await prepareImage(await demoPhoto(false))
  const foundImage=await prepareImage(await demoPhoto(true))
  const lost={name:'Black water bottle',category:'Bottles',color:'Black',features:'Silver lid',
    location:'Central Library',occurred:'2026-01-01T10:00:00Z',description:'Black insulated bottle with a silver screw-on lid by the library reading area.',image}
  const found={...lost,image:foundImage,location:'Library Entrance',occurred:'2026-01-01T10:20:00Z',
    description:'Dark reusable flask with a brushed silver cap near the library doors.',clues:[
      {question:'Engraving or label',answer:'Pine Trail 07'},
      {question:'Mark or pattern',answer:'Yellow chevrons'}
    ]}
  lost.vision=await ai.vision(image)
  console.log('Lost photo analysis:',lost.vision ? ai.status().model : 'no validated model output')
  found.vision=await ai.vision(foundImage)
  console.log('Found photo analysis:',found.vision ? ai.status().model : 'no validated model output')
  const semantic=await ai.compare(lost,found)
  const comparison=scoreMatch(lost,found,semantic)
  console.log('Comparison:',comparison.method,JSON.stringify(comparison.factors))
  const questions=await ai.questions(found)
  console.log('Ownership questions:',questions.method)
  const answer=await ai.verify('yellow chevrons','yellow V-shaped stripes')
  console.log('Synthetic answer check:',answer?.equivalent===true ? 'matched' : 'unverified')
  if(!lost.vision||!found.vision||!semantic||Object.values(comparison.factors).some(value=>!Number.isFinite(value))||questions.method!=='Gemini'||!answer?.equivalent){
    throw new Error('One or more required live checks failed.')
  }
}

run().catch(error=>{
  // Only report messages owned by this script, never provider errors or response bodies.
  const safe=new Set([
    'Set GEMINI_API_KEY before running the live smoke test.',
    'The authenticated listing did not return every configured model.',
    'One or more required live checks failed.'
  ])
  console.error(safe.has(error.message)?error.message:'Live smoke test could not complete.')
  process.exitCode=1
})
