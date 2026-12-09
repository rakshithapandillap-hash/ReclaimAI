import sharp from 'sharp'

// Fictional evidence with two viewpoints, generated locally for the demo.
const photos = new Map()
export function demoPhoto(found) {
  if (!photos.has(found)) photos.set(found, render(found))
  return photos.get(found)
}
async function render(found) {
  const width=320, height=220
  const data=Buffer.alloc(width*height*3)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const relative=x-(found ? 168 : 153)+(y-100)*(found ? 0.08 : -0.07)
    const floor=Math.exp(-(relative*relative/2400+(y-186)**2/38))
    const side=Math.abs(relative)
    const shade=Math.round(5*Math.sin(x*.035)+4*Math.cos(y*.045)-42*floor)
    let color=found ? [213+shade,218+shade,205+shade] : [226+shade,220+shade,206+shade]
    const radius=y>161 ? 27-Math.max(0,y-174)*.65 : Math.min(27,15+(y-52)*.68)
    const gloss=Math.round(29*Math.exp(-((relative+12)**2)/77)-12*side/27)
    if (y>=53&&y<185&&side<radius) color=y>175 ? [142+gloss,163+gloss,152+gloss] : [42+gloss,95+gloss,75+gloss]
    if (y>=35&&y<60&&side<16) {
      const grip=x%3===0 ? 4 : 0
      color=[32+grip,42+grip,38+grip]
    }
    const offset=(y*width+x)*3
    for(let i=0;i<3;i++) data[offset+i]=color[i]
  }
  const png=await sharp(data,{raw:{width,height,channels:3}}).png().toBuffer()
  return 'data:image/png;base64,'+png.toString('base64')
}
