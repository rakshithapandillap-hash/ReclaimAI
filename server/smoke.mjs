import {createGemini,prepareImage} from './agents.mjs'
import {demoPhoto} from './demo.mjs'

if (!process.env.GEMINI_API_KEY) {
  console.error('Set GEMINI_API_KEY to run the live Gemini smoke check.')
  process.exitCode=1
} else {
  const ai=createGemini()
  const image=await prepareImage(await demoPhoto(false))
  const vision=await ai.vision(image)
  const report={name:'Green bottle',category:'Accessories',description:'Matte green insulated bottle with a black lid.',color:'Green',image,vision}
  const comparison=vision && await ai.compare(report,report)
  const verification=comparison && await ai.verify('yellow chevrons','yellow V-shaped stripes')
  if (!vision || !comparison || !verification) {
    console.error('Gemini smoke check failed. Check the model, credentials, quota and structured-output support.')
    process.exitCode=1
  } else console.log('Gemini returned validated vision, comparison and semantic verification responses.')
}
