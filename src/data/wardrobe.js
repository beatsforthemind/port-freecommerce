/**
 * What the station's people wear, as plain data and pure functions: no imports, nothing
 * drawn, no clock and no chance. The figure builders ask here for their garment choices,
 * so the same answers can also be put into words.
 */

/** Shared, deliberately restrained character language; factories own no caches. */
export const HUMAN_PALETTE = Object.freeze({
  coats: ['#526563','#8b705b','#7d8181','#a09278','#4d5968','#796268','#a87351','#536054'],
  trousers: ['#333e43','#43484a','#4c4e49','#384744'],
  skin: ['#c9a58e','#bb8b6b','#a57656','#82583f','#674534','#49332c','#bf957c'],
  hair: ['#1d1b1a','#2f241d','#46362a','#5f4a36','#6e452e','#63615d','#8f8c84','#7e6744'],
  trim: ['#b4ad96','#766f60','#363d3e','#8d9b8c'],
  // Close-fitting layers worn under a vest or an open jacket.
  under: ['#3a4449','#8e968d','#5b6059','#2f3639','#a39a86'],
  // Station issue: the amber of the deck markings, and the pale and teal of its signs.
  signal: ['#c48a3f','#b7bea6','#6f9a96'],
});

export function travelPackColor(index){return index%3===0?(index%2?'#89694f':'#68786b'):'#58685f';}
export function travelPackPieceColor(piece,index){return piece.role==='body'?travelPackColor(index):piece.role==='flap'?'#888773':piece.role==='fastener'?'#b0ad96':'#3c4440';}

// The sRGB transfer curve, with the renderer's own constants: a shade worked out here is,
// digit for digit, the string the figure builders used to derive from the renderer's colour type.
const toLinear=c=>c<0.04045?c*0.0773993808:Math.pow(c*0.9478672986+0.0521327014,2.4);
const toDisplay=c=>c<0.0031308?c*12.92:1.055*Math.pow(c,0.41666)-0.055;

/** A colour darkened (or lifted) by `factor` in linear light, as a `#rrggbb` string. */
export function shade(hex,factor) {
  const value=parseInt(hex.slice(1),16);
  let result=0;
  for(const shift of [16,8,0]) {
    const channel=toDisplay(toLinear((value>>shift&255)/255)*factor);
    result+=Math.round(Math.max(0,Math.min(255,channel*255)))*2**shift;
  }
  return `#${('000000'+result.toString(16)).slice(-6)}`;
}

// Plain names for the colours a description can mention. A shade of a coat keeps the coat's name.
const COLOUR_NAMES=Object.freeze({
  '#526563':'slate green','#8b705b':'brown','#7d8181':'grey','#a09278':'sand','#4d5968':'slate blue','#796268':'mauve','#a87351':'rust','#536054':'moss green',
  '#333e43':'dark slate','#43484a':'charcoal','#4c4e49':'dark olive','#384744':'dark green',
  '#1d1b1a':'black','#2f241d':'dark brown','#46362a':'brown','#5f4a36':'light brown','#6e452e':'auburn','#63615d':'dark grey','#8f8c84':'silver','#7e6744':'sandy',
  '#b4ad96':'stone','#766f60':'taupe','#363d3e':'charcoal','#8d9b8c':'sage',
  '#3a4449':'charcoal','#8e968d':'pale grey','#5b6059':'olive grey','#2f3639':'dark slate','#a39a86':'stone',
  '#c48a3f':'amber','#b7bea6':'pale','#6f9a96':'teal','#4f5a5c':'grey',
  '#89694f':'tan','#68786b':'sage','#58685f':'grey-green','#b1a58c':'canvas',
});

/** The plain name of a wardrobe colour, or the colour itself where it has none. */
export function colourName(hex){return COLOUR_NAMES[hex]||hex;}

const HELMET_GREY='#4f5a5c',APRON_CANVAS='#b1a58c';
const pick=(list,index)=>list[index%list.length];
const packOf=index=>({body:travelPackColor(index),straps:travelPackPieceColor({role:'strap'},index),flap:travelPackPieceColor({role:'flap'},index),fastener:travelPackPieceColor({role:'fastener'},index)});

function finish(wardrobe,cutWord) {
  const {colours,cut,hair,helmet,pack,armband,apron}=wardrobe;
  wardrobe.words=Object.freeze({
    cut:cutWord,
    colour:colourName(colours.coat),
    // A vest shows the close layer under it along both arms.
    sleeves:cut==='vest'?colourName(colours.sleeve):null,
    // What is seen first of a head: the helmet's colour, or the hair's.
    head:helmet?`${colourName(helmet.colour)} helmet`:`${colourName(hair.colour)} hair`,
    // How the hair is worn; nothing shows under a helmet.
    hair:hair?`${hair.full?'full':'cropped'}${hair.long?', worn long':hair.tied?', tied back':''}`:null,
    pack:pack?colourName(pack.body):null,
    armband:armband?colourName(armband):null,
    apron:apron?colourName(apron):null,
  });
  for(const record of [colours,wardrobe.badges,hair,helmet,pack])if(record)Object.freeze(record);
  return Object.freeze(wardrobe);
}

/**
 * The garments of the resident numbered `index`: the walkers, readers and talkers of the
 * station. `seated` is a reader on a bench; `docks` is someone whose home is the docks,
 * who wears station issue like every eighth resident elsewhere.
 *
 * `cut` is one of coverall, coat, jacket, vest, tunic. `longCoat` is kept apart from it
 * because the builders draw the knee-length skirts from it alone: a coverall can have them.
 */
export function wardrobeFor(index,{seated=false,docks=false}={}) {
  const coat=pick(HUMAN_PALETTE.coats,index);
  const skin=HUMAN_PALETTE.skin[(index*3)%HUMAN_PALETTE.skin.length];
  const workwear=docks||index%8===0;
  const longCoat=index%4===1&&!seated;
  // Besides the crew coverall and the long coat: a trimmed jacket, a vest over a close
  // undersuit, and a plain tunic.
  const cut=workwear?'coverall':longCoat?'coat':['jacket','vest','tunic'][index%3];
  const trim=pick(HUMAN_PALETTE.trim,index);
  const under=pick(HUMAN_PALETTE.under,index);
  const signal=HUMAN_PALETTE.signal[index%5===0?1:0];
  // A coverall is one garment, so its legs take the body's colour a shade down.
  const trousers=workwear?shade(coat,.84):pick(HUMAN_PALETTE.trousers,index);
  const sleeve=cut==='vest'?under:coat;
  const collar=cut==='coverall'?'#2e3537':cut==='vest'?under:cut==='jacket'?trim:shade(coat,.8);
  const boots=workwear?'#272e30':index%3===1?'#3b3229':'#29353a';
  const gloved=workwear&&index%2===0;
  // Deck crew wear a hard cranial; everyone else shows their hair.
  const helmeted=workwear&&index%2===0;
  return finish({
    kind:'resident',index,cut,workwear,longCoat,seated,gloved,
    colours:{
      coat,sleeve,collar,trousers,boots,skin,trim,under,signal,
      // A long coat closes over the hips.
      hips:longCoat?coat:trousers,
      hands:gloved?shade(coat,.55):skin,
      // A jacket's cuffs are trimmed; a long coat's are turned back in its own colour.
      cuffs:cut==='jacket'?trim:cut==='coat'?shade(coat,.8):null,
    },
    // Station issue carries a signal band on each upper arm; a tunic has a band of trim there.
    armband:workwear?signal:cut==='tunic'?trim:null,
    apron:null,
    belt:workwear,
    badges:{collar:workwear,chest:index%4===0},
    helmet:helmeted?{colour:index%4===0?HELMET_GREY:HUMAN_PALETTE.signal[0]}:null,
    hair:helmeted?null:{colour:HUMAN_PALETTE.hair[(index*5+(index>>3))%HUMAN_PALETTE.hair.length],full:index%3===1,long:index%5===1,tied:index%5!==1&&index%6===3},
    earpiece:!helmeted&&index%7===3,
    // Readers have put their bags down.
    pack:!seated&&(index%3===0||index%4===2)?packOf(index):null,
  },workwear?(longCoat?'skirted coverall':'coverall'):cut==='coat'?'long coat':cut);
}

/** The garments of concourse commuter `index`: a jacket, or a vest over a close undersuit. */
export function commuterWardrobe(index) {
  const coat=pick(HUMAN_PALETTE.coats,index),trousers=pick(HUMAN_PALETTE.trousers,index);
  const skin=HUMAN_PALETTE.skin[(index*3)%HUMAN_PALETTE.skin.length];
  const under=pick(HUMAN_PALETTE.under,index),trim=pick(HUMAN_PALETTE.trim,index);
  const cut=index%3===1?'vest':'jacket';
  return finish({
    kind:'commuter',index,cut,workwear:false,longCoat:false,seated:false,gloved:false,
    colours:{coat,sleeve:cut==='vest'?under:coat,collar:cut==='vest'?under:trim,trousers,boots:index%2?'#3b3229':'#293338',skin,trim,under,signal:null,hips:trousers,hands:skin,cuffs:null},
    armband:null,apron:null,belt:false,badges:{collar:false,chest:false},helmet:null,
    hair:{colour:HUMAN_PALETTE.hair[(index*3+1)%HUMAN_PALETTE.hair.length],full:index%3===1,long:false,tied:false},
    earpiece:false,
    pack:index%3===0?packOf(index):null,
  },cut);
}

/**
 * The garments of promenade shopkeeper `index`, in the order the keepers are placed.
 * `pose` is what they are doing; those serving or folding wear an apron.
 */
export function keeperWardrobe(index,{pose='reading'}={}) {
  const coat=HUMAN_PALETTE.coats[(index*3+1)%HUMAN_PALETTE.coats.length],trousers=HUMAN_PALETTE.trousers[index%4];
  const skin=HUMAN_PALETTE.skin[(index*3)%HUMAN_PALETTE.skin.length],trim=HUMAN_PALETTE.trim[index%4];
  return finish({
    kind:'keeper',index,cut:'jacket',workwear:false,longCoat:false,seated:false,gloved:false,pose,
    colours:{coat,sleeve:coat,collar:trim,trousers,boots:'#29353a',skin,trim,under:null,signal:null,hips:trousers,hands:skin,cuffs:null},
    armband:null,apron:pose==='serving'||pose==='folding'?APRON_CANVAS:null,belt:false,badges:{collar:false,chest:false},helmet:null,
    hair:{colour:HUMAN_PALETTE.hair[(index*3+1)%HUMAN_PALETTE.hair.length],full:index%3===1,long:false,tied:false},
    earpiece:false,pack:null,
  },'jacket');
}

/** The garments of Exchange stallkeeper `index`, in the order the stalls are built: all wear an apron. */
export function stallkeeperWardrobe(index) {
  const coat=HUMAN_PALETTE.coats[(index*2+1)%HUMAN_PALETTE.coats.length],trousers=pick(HUMAN_PALETTE.trousers,index);
  const skin=HUMAN_PALETTE.skin[(index*2+1)%HUMAN_PALETTE.skin.length];
  const under=pick(HUMAN_PALETTE.under,index),trim=pick(HUMAN_PALETTE.trim,index);
  return finish({
    kind:'stallkeeper',index,cut:'jacket',workwear:false,longCoat:false,seated:false,gloved:false,
    colours:{coat,sleeve:coat,collar:under,trousers,boots:'#293338',skin,trim,under,signal:null,hips:trousers,hands:skin,cuffs:null},
    armband:null,apron:trim,belt:false,badges:{collar:false,chest:false},helmet:null,
    hair:{colour:HUMAN_PALETTE.hair[(index*3+2)%HUMAN_PALETTE.hair.length],full:index%2===1,long:false,tied:false},
    earpiece:false,pack:null,
  },'jacket');
}

const article=word=>/^[aeiou]/.test(word)?'an':'a';

/**
 * A wardrobe in a line of plain words, for example
 * "a rust coverall, amber armbands, an amber deck helmet, a sage travel pack".
 */
export function describeWardrobe(wardrobe) {
  const {words}=wardrobe;
  const parts=[`${article(words.colour)} ${words.colour} ${words.cut}${words.sleeves?` over ${words.sleeves} sleeves`:''}`];
  if(words.apron)parts.push(`${article(words.apron)} ${words.apron} apron`);
  if(words.armband)parts.push(`${words.armband} armbands`);
  if(wardrobe.helmet)parts.push(`${article(words.head)} ${words.head.replace(' helmet',' deck helmet')}`);
  else {
    const [cut,worn]=words.hair.split(', ');
    parts.push(`${cut} ${words.head}${worn?`, ${worn}`:''}`);
  }
  if(words.pack)parts.push(`${article(words.pack)} ${words.pack} travel pack`);
  return parts.join(', ');
}
