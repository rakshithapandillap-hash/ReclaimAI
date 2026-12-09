import {createGemini,prepareImage} from './agents.mjs'
import {demoPhoto} from './demo.mjs'

if (!process.env.GEMINI_API_KEY) {
  console.error('Set GEMINI_API_KEY to run the live Gemini smoke check.')
  process.exitCode=1
} else {
  const ai=createGemini()
  const available=await ai.listModels().catch(()=>[])
  if(!available.length){
    console.error('The authenticated model list did not include either configured model.')
    process.exit(1)
  }
  console.log('Available configured models:',available.join(', '))
  const image=await prepareImage(await demoPhoto(false))
  const vision=await ai.vision(image)
  const report={name:'Green bottle',category:'Accessories',description:'Matte green insulated bottle with a black lid.',color:'Green',image,vision}
  const comparison=vision && await ai.compare(report,report)
  const questions=comparison && await ai.questions({...report,clues:[
    {question:'Engraving or label',answer:'Pine Trail 07'},
    {question:'Mark or pattern',answer:'Yellow chevrons'}
  ]})
  const verification=questions && await ai.verify('yellow chevrons','yellow V-shaped stripes')
  if (!vision || !comparison || questions?.method!=='Gemini' || !verification?.equivalent) {
    console.error('Gemini smoke check failed. Check the model, credentials, quota and structured-output support.')
    process.exitCode=1
  } else console.log('Gemini passed vision, semantic comparison, ownership question generation and paraphrased answer checks.')
}
