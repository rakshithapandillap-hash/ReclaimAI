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
    if (y>=53&&y<185&&side<radius) color=[34+gloss,38+gloss,41+gloss]
    if (y>=35&&y<60&&side<16) {
      const grip=x%3===0 ? 4 : 0
      color=[146+grip+gloss,152+grip+gloss,158+grip+gloss]
    }
    const offset=(y*width+x)*3
    for(let i=0;i<3;i++) data[offset+i]=color[i]
  }
  const png=await sharp(data,{raw:{width,height,channels:3}}).png().toBuffer()
  return 'data:image/png;base64,'+png.toString('base64')
}

const accessories = [
  {
    id:'headphones',name:'Navy wireless headphones',category:'Electronics',color:'Navy blue',features:'Padded headband and folding ear cups',
    lost:'Closed-back navy headphones with worn cushioning. I set them beside the charging outlets while studying.',
    found:'Found a pair of folding blue over-ear headphones on a bench near the power outlets. The left ear pad is slightly worn.',
    locations:['Science Hall','Science Hall'],hours:19,clues:['JUNO written inside the left cup','Two small green dots under the band'],
    art:`<path d="M84 125v-23a76 76 0 0 1 152 0v23" fill="none" stroke="#142139" stroke-width="19"/><path d="M85 105a75 75 0 0 1 150 0" fill="none" stroke="#526481" stroke-width="4"/><rect x="75" y="111" width="43" height="68" rx="16" fill="url(#body)" stroke="#182238" stroke-width="4"/><rect x="202" y="111" width="43" height="68" rx="16" fill="url(#body)" stroke="#182238" stroke-width="4"/><rect x="104" y="121" width="18" height="48" rx="9" fill="#1a2030"/><rect x="198" y="121" width="18" height="48" rx="9" fill="#1a2030"/>`,
    palette:['#567197','#222e48']
  },
  {
    id:'backpack',name:'Olive canvas backpack',category:'Bags',color:'Olive green',features:'Tan zip pulls and mesh side pockets',
    lost:'Olive canvas daypack with tan zipper pulls and a lightly scuffed bottom. Last seen beside a chair after lunch.',
    found:'Olive-green rucksack near the cafeteria seating, with a zip front pocket, tan pulls and two black mesh sleeves.',
    locations:['Student Union','Student Union'],hours:8,clues:['Blue thread repair under the left strap','A faded star drawn inside the small pocket'],
    art:`<path d="M141 47V38q19-22 38 0v9" fill="none" stroke="#444a33" stroke-width="8"/><path d="M112 80q-36 10-28 89l30 14m94-103q36 10 28 89l-30 14" fill="none" stroke="#353b2b" stroke-width="11"/><path d="M102 87q2-43 57-44t59 44l9 86q2 15-16 17H106q-15-2-14-17z" fill="url(#body)" stroke="#3e4630" stroke-width="3"/><rect x="108" y="113" width="104" height="61" rx="15" fill="#6e7754" stroke="#444d34" stroke-width="3"/><path d="M118 124h83M113 82q48-36 94 0" fill="none" stroke="#3d4532" stroke-width="3"/><path d="m187 122 6 15m-6-63 7 13" stroke="#c29b62" stroke-width="4" stroke-linecap="round"/>`,
    palette:['#859265','#4e583f']
  },
  {
    id:'notebook',name:'Ochre spiral notebook',category:'Books',color:'Ochre',features:'A5 size, rounded corners and metal coil',
    lost:'Small ochre notebook with a black spiral binding and rounded corners. I left it near the library reading desks.',
    found:'A light ochre A5 spiral notebook on a reading table. The cover has a pale edge mark and a cream binding.',
    locations:['Central Library','Library Entrance'],hours:31,foundHours:12,clues:['A pencil sketch of Saturn on the inside cover','A folded blue note on page twelve'],
    art:`<rect x="101" y="56" width="128" height="132" rx="9" fill="#e8ddc2"/><rect x="90" y="43" width="132" height="134" rx="8" fill="url(#body)" stroke="#906421" stroke-width="3"/><path d="M117 140h75m-75 13h65" stroke="#f2c77a" stroke-width="2" opacity=".65"/><path d="M88 56h16m-16 13h16m-16 13h16m-16 13h16m-16 13h16m-16 13h16m-16 13h16m-16 13h16m-16 13h16" stroke="#37342b" stroke-linecap="round" stroke-width="4"/>`,
    palette:['#d8a544','#aa7528']
  },
  {
    id:'umbrella',name:'Burgundy folding umbrella',category:'Accessories',color:'Burgundy',features:'Folded travel size and curved black handle',
    lost:'A compact burgundy umbrella with a black hooked handle and matching strap, likely left near the entrance.',
    found:'A folded dark-red umbrella by the entry mat. It has a curved black handle and a short red fastening strap.',
    locations:['North Gate','North Gate'],hours:5,clues:['Tiny white triangle beneath the strap','Two silver stitches inside the first fold'],
    art:`<path d="M148 43v-11m1 124v23c0 24 36 27 36 1v-11" fill="none" stroke="#352b32" stroke-linecap="round" stroke-width="8"/><path d="m149 42-38 100q-1 14 17 17h43q20-3 19-16z" fill="url(#body)" stroke="#571e33" stroke-width="3"/><path d="m149 48-14 110m14-109 17 108" stroke="#d87380" opacity=".55" stroke-width="2"/><path d="M118 128q32 7 64 0" fill="none" stroke="#54283b" stroke-width="10"/><circle cx="174" cy="130" r="3" fill="#ac9299"/>`,
    palette:['#aa485d','#682840']
  },
  {
    id:'keys',name:'Keys with a teal fob',category:'Keys',color:'Silver and teal',features:'Two metal keys on a circular ring',
    lost:'Two silver keys on a plain metal ring with a scratched teal oval fob. I may have dropped them by the sports entrance.',
    found:'Two brass keys on a ring with a burgundy tag, found by the north gate security desk.',
    foundName:'Brass keys with a burgundy tag',foundColor:'Brass and burgundy',
    locations:['Sports Center','North Gate'],hours:42,foundHours:2,clues:['Letter R scratched into the back of the fob','A little amber bead on the split ring'],
    art:`<circle cx="147" cy="92" r="28" fill="none" stroke="#879397" stroke-width="8"/><circle cx="147" cy="91" r="26" fill="none" stroke="#d4dadc" stroke-width="3"/><path d="M110 98q-22 3-19 25l-11 49 12 7 7-10 7 3 10-29q19-10 11-28t-17-17z" fill="#c1c9ca" stroke="#6b777c" stroke-width="3"/><circle cx="111" cy="119" r="6" fill="#7a8180"/><path d="M161 101q-15 16 1 29l17 46 13-4-2-8 8-1-11-38q11-14-1-27t-25 3z" fill="#dee1dd" stroke="#85908e" stroke-width="3"/><circle cx="172" cy="111" r="6" fill="#8c918d"/><ellipse cx="201" cy="78" rx="26" ry="17" transform="rotate(-25 201 78)" fill="url(#body)" stroke="#1c5755" stroke-width="3"/><circle cx="181" cy="85" r="4" fill="#baccbf"/>`,
    palette:['#5fa49b','#276761'],foundPalette:['#a84d61','#682b3d']
  }
]

export function demoCatalogue() {
  return accessories.flatMap(item=>[false,true].map(found=>({
    key:item.id+':'+(found?'found':'lost'),
    kind:found?'found':'lost',
    hours:found?(item.foundHours??item.hours-0.75):item.hours,
    name:found?(item.foundName||item.name):item.name,category:item.category,color:found?(item.foundColor||item.color):item.color,features:item.features,
    description:found?item.found:item.lost,location:item.locations[Number(found)],
    clues:found?item.clues.map((answer,index)=>({question:index?'Mark or pattern':'Other private detail',answer})):[],
    photo:()=>cataloguePhoto(item,found)
  })))
}

async function cataloguePhoto(item,found) {
  // Two synthetic viewpoints share the item artwork but use different light and framing.
  const [highlight,shade]=found?(item.foundPalette||item.palette):item.palette
  const art=found&&item.id==='keys'?item.art.replace('#c1c9ca','#c9a260').replace('#dee1dd','#e4bd76')
    :found&&item.id==='notebook'?item.art.replace('#37342b','#f0dfbc'):item.art
  const frame=found?'translate(-4 9) rotate(8 160 110) scale(.96)':'translate(4 0) rotate(-6 160 110)'
  const background=found?'#bbc9c8':'#cbbda9'
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220"><defs>
    <linearGradient id="body" x2="1" y2="1"><stop stop-color="${highlight}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
    <radialGradient id="backdrop" cy=".38" r=".72"><stop stop-color="#f7f3e9"/><stop offset="1" stop-color="${background}"/></radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="7"/></filter>
    </defs><rect width="320" height="220" fill="url(#backdrop)"/><ellipse cx="162" cy="185" rx="76" ry="12" fill="#423d36" opacity=".25" filter="url(#blur)"/>
    <g transform="${frame}">${art}</g></svg>`
  const png=await sharp(Buffer.from(svg)).png().toBuffer()
  return 'data:image/png;base64,'+png.toString('base64')
}
