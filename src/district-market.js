import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHumanHeadGeometry, createHumanHairGeometry, createHumanTorsoGeometry, createHumanLimbGeometry, HUMAN_PROFILE } from './humanoid.js';
import { stallkeeperWardrobe } from './data/wardrobe.js';
import { applyIndustrialSurface } from './surfaces.js';

/**
 * The Exchange is an accreted neighbourhood rather than a shopping corridor.
 * Alternating islands turn the public street twice before it reaches the
 * common table; its two loops also give the population a useful place to go.
 */
export function buildMarketDistrict({box, solid, footprint:registerFootprint, sign, mesh, decal, m, glow}) {
  const footprint = [
    [-32,18],[-43,18],[-43,12],[-65,12],[-65,10],[-91,10],
    [-91,14],[-99,14],[-99,36],[-94,36],[-94,49],[-69,49],
    [-69,44],[-49,44],[-49,48],[-39,48],[-39,42],[-32,42],
  ];
  const resources = [];
  const deck = new THREE.MeshStandardMaterial({color:'#625242',roughness:.96,metalness:.1});
  applyIndustrialSurface(deck, {surface: 'paving'});
  const fabric = new THREE.MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:1,metalness:0,side:THREE.DoubleSide});
  resources.push(deck,fabric);
  let boxes = 0, solids = 0, labels = 0, customTriangles = 0, customDrawCalls = 0;
  const B = (...args) => {boxes++; return box(...args);};
  const S = (...args) => {boxes++; solids++; return solid(...args);};
  const L = (...args) => {labels++; return sign(...args);};
  const G = (geometry,material,...args) => {
    customTriangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count)/3;
    customDrawCalls++;
    return mesh(geometry,material,...args);
  };
  const shape = new THREE.Shape();
  footprint.forEach(([x,z],i) => i ? shape.lineTo(x,-z) : shape.moveTo(x,-z));
  shape.closePath();
  const floor = new THREE.ShapeGeometry(shape);
  floor.rotateX(-Math.PI/2);
  G(floor,deck,0,0,0);
  const hull = floor.clone();
  const index = hull.index;
  for(let i=0;i<index.count;i+=3){const b=index.getX(i+1);index.setX(i+1,index.getX(i+2));index.setX(i+2,b);}
  hull.computeVertexNormals();
  G(hull,m.dark,0,10.8,0);

  // A stepped pressure envelope follows the actual street's irregular outline.
  // The eastern edge is an open connection to the concourse.
  for(let i=0;i<footprint.length;i++){
    const a=footprint[i], b=footprint[(i+1)%footprint.length];
    if(a[0]===-32 && b[0]===-32) continue;
    const x=(a[0]+b[0])/2, z=(a[1]+b[1])/2;
    const w=Math.abs(a[0]-b[0])||.32, d=Math.abs(a[1]-b[1])||.32;
    const height=i%3===0 ? 9.3 : 10.8;
    // The wall stands on its rust band (top 2.24) instead of continuing behind it: only 2.5 cm
    // apart, the two faces flicker when seen from the docks or the far end of the hall.
    // The last 6 m of a wall that runs to the doorway is under the concourse shell (underside 6.5);
    // it stops at the underside there, so that no wall end lies in the shell's face.
    const under=Math.max(a[0],b[0])===-32 ? 6 : 0;
    B(m.wall,x-under/2,(height+2.24)/2,z,w-under,height-2.24,d);
    if(under) B(m.wall,-35,(6.5+2.24)/2,z,under,6.5-2.24,d);
    B(m.rust,x,1.12,z,w+.05,2.24,d+.05);
    B(m.steel,x,height-.25,z,w+.15,.28,d+.15);
  }
  // The old hall-sized opening becomes a compressed, legible street entrance.
  // These close its unused edges while leaving the full public route open.
  // Both meet the concourse shell overhead, leaving no slot above them.
  for(const z of [14,46]) B(m.wall,-32.5,3.25,z,.85,6.5,8.1);
  B(m.steel,-32.5,6.2,30,.85,.6,24);

  const geometryBatches = new Map();
  const transform = new THREE.Object3D();
  function piece(geometry,material,x,y,z,rx=0,ry=0,rz=0){
    let baked=geometry.index ? geometry.toNonIndexed() : geometry;
    if(baked!==geometry) geometry.dispose();
    for(const key of Object.keys(baked.attributes)) if(key!=='position' && key!=='normal') baked.deleteAttribute(key);
    transform.position.set(x,y,z);transform.rotation.set(rx,ry,rz);transform.scale.set(1,1,1);transform.updateMatrix();
    baked.applyMatrix4(transform.matrix);
    if(!geometryBatches.has(material)) geometryBatches.set(material,[]);
    geometryBatches.get(material).push(baked);
  }
  const canopies = [];
  // The existing matte, vertex-coloured fabric batch also carries the four
  // stationary stallkeepers. Skin stays nonmetallic without another draw.
  const personGeometry={head:createHumanHeadGeometry(),cap:createHumanHairGeometry(),torso:createHumanTorsoGeometry(),limb:createHumanLimbGeometry(),box:new THREE.BoxGeometry(1,1,1)};
  const personRoot=new THREE.Object3D(),personPart=new THREE.Object3D();
  const personStart=new THREE.Vector3(),personEnd=new THREE.Vector3(),personDirection=new THREE.Vector3(),personUp=new THREE.Vector3(0,1,0),personRotation=new THREE.Quaternion(),personTint=new THREE.Color();
  let vendorCount=0;
  // Where each stallkeeper stands and what they wear, for anything that needs to find them.
  const stallkeepers=[];
  function personPiece(type,tint,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,quaternion) {
    const source=personGeometry[type].clone();
    const geometry=source.index?source.toNonIndexed():source;
    if(geometry!==source)source.dispose();
    for(const name of Object.keys(geometry.attributes))if(!['position','normal','color'].includes(name))geometry.deleteAttribute(name);
    const count=geometry.attributes.position.count;
    let colors=geometry.attributes.color;
    if(!colors){colors=new THREE.BufferAttribute(new Float32Array(count*3).fill(1),3);geometry.setAttribute('color',colors);}
    personTint.set(tint);
    for(let i=0;i<count;i++)colors.setXYZ(i,colors.getX(i)*personTint.r,colors.getY(i)*personTint.g,colors.getZ(i)*personTint.b);
    personPart.position.set(x,y,z);personPart.rotation.set(rx,ry,rz);if(quaternion)personPart.quaternion.copy(quaternion);personPart.scale.set(sx,sy,sz);personPart.updateMatrix();
    geometry.applyMatrix4(personPart.matrix);geometry.applyMatrix4(personRoot.matrix);canopies.push(geometry);
  }
  // `top` is how far the shell runs past its upper joint; every shell runs 12.5 mm past the lower one.
  function personSegment(tint,a,b,width,depth,top=.0125) {
    personStart.set(...a);personEnd.set(...b);personDirection.subVectors(personStart,personEnd);
    const length=personDirection.length();personRotation.setFromUnitVectors(personUp,personDirection.normalize());
    personStart.add(personEnd).multiplyScalar(.5).addScaledVector(personDirection,(top-.0125)*.5);
    personPiece('limb',tint,personStart.x,personStart.y,personStart.z,width,length+.0125+top,depth,0,0,0,personRotation);
  }
  function stallkeeper(x,z,yaw) {
    // Which garments, in which colours, is decided in the wardrobe.
    const index=vendorCount++,wear=stallkeeperWardrobe(index),{coat,skin,trousers}=wear.colours;
    personRoot.position.set(x,0,z);personRoot.rotation.set(0,yaw,0);personRoot.scale.set(1,1,1);personRoot.updateMatrix();
    personPiece('torso',coat,0,HUMAN_PROFILE.torsoY,0,...HUMAN_PROFILE.torsoScale);
    const turn=index%2?.09:-.06,fuller=wear.hair.full?1.06:1;
    personPiece('head',skin,0,HUMAN_PROFILE.headY,0,...HUMAN_PROFILE.headScale,0,turn);
    personPiece('cap',wear.hair.colour,0,HUMAN_PROFILE.headY,0,...HUMAN_PROFILE.headScale.map(value=>value*fuller),0,turn);
    // Neck, a stand collar, rounded hips, and an apron hung clear of the chest.
    personPiece('limb',skin,0,1.492,.003,.112,.125,.115);
    personPiece('limb',wear.colours.collar,0,1.458,.003,.152,.06,.148);
    personPiece('limb',trousers,0,.886,0,.33,.12,.22);
    personPiece('box',wear.apron,0,.99,.152,.26,.40,.02);
    for(const side of [-1,1]) {
      personSegment(trousers,[side*.112,.88,0],[side*.12,.48,.015],.15,.165);
      personSegment(trousers,[side*.12,.48,.015],[side*.13,.105,0],.118,.132);
      // A boot: a sole on the deck and a rounded upper, taller at the heel than at the toe.
      personPiece('box','#1d2325',side*.13,.014,.065,.13,.028,.26);
      personPiece('limb',wear.colours.boots,side*.13,.067,.061,.122,.24,.1,-Math.PI/2);
      const working=side>0||index%2===0;
      const shoulder=[side*.272,HUMAN_PROFILE.shoulderY,0],elbow=[side*.29,1.10,working?.17:.025],wrist=[side*(working?.20:.29),working?1.04:.84,working?.38:.045];
      // The sleeve's rounded top is the shoulder (lower for a working arm, which leans forward).
      personSegment(coat,shoulder,elbow,.14,.152,working?-.03:.006);personSegment(coat,elbow,wrist,.108,.12);
      // A working hand lies flat over the counter; a resting one hangs edge-on to the thigh.
      if(working)personPiece('limb',skin,wrist[0],1.03,.43,.086,.14,.05,-Math.PI/2);
      else personPiece('limb',skin,wrist[0],.785,.045,.054,.125,.088);
    }
    return {index,x,y:0,z,yaw,height:HUMAN_PROFILE.height,wardrobe:wear};
  }

  function canopy(x,z,w,d,y,tint,tilt=.3){
    const geometry=new THREE.BufferGeometry();
    const points=[
      x-w/2,y-tilt,z-d/2, x+w/2,y+tilt,z-d/2, x+w/2,y+.1,z+d/2,
      x-w/2,y-tilt,z-d/2, x+w/2,y+.1,z+d/2, x-w/2,y-.35,z+d/2,
    ];
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    const c=new THREE.Color(tint),colors=[];
    for(let i=0;i<6;i++) colors.push(c.r,c.g,c.b);
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();canopies.push(geometry);
    for(const side of [-1,1]){
      B(m.dark,x+side*w/2,y/2,z-d/2,.09,y,.09);
      B(m.dark,x,y+.05,z+side*d/2,w,.075,.075);
    }
    // A scalloped edge makes individual awnings read as repaired fabric.
    for(let i=0;i<Math.ceil(w/1.1);i++) B(i%2?m.cloth:m.cream,x-w/2+.5+i*1.1,y-.45,z+d/2,1.04,.45,.055);
  }

  function stall({id,x,z,w,d,face,tint,name,kind}){
    const east=face==='east', faceX=east?x+w/2+.1:x, faceZ=east?z:z+d/2+.1;
    // Preserve the original private stall collider, while leaving actual floor
    // inside the counter recess for an adult rather than a floating bust.
    registerFootprint(x,.58,z,w,1.16,d);solids++;
    if(east){
      B(m.dark,x-w/2,2.45,z,.22,4.9,d);
      for(const side of [-1,1]) B(tint,x,1.8,z+side*d/2,w,3.6,.22);
      // The counter front stops under the counter top (y .81), not inside it: their ends shared a plane.
      B(tint,faceX+.26,.405,z,.12,.81,d-.35);
      B(m.stallTop,faceX,.90,z,.72,.18,d-.35);
      L(name,faceX+.09,3.55,z,d-.5,.86,Math.PI/2,'#eed0a0','#392f2b');
    }else{
      B(m.dark,x,2.45,z-d/2,w,4.9,.22);
      for(const side of [-1,1]) B(tint,x+side*w/2,1.8,z,.22,3.6,d);
      B(tint,x,.405,faceZ+.26,w-.35,.81,.12);
      B(m.stallTop,x,.90,faceZ,w-.35,.18,.72);
      L(name,x,3.65,faceZ+.08,w-.5,.86,0,'#eed0a0','#392f2b');
    }
    for(let row=0;row<3;row++){
      const y=1.72+row*.66;
      if(east) B(m.steel,x-w/2+.3,y,z,.5,.075,d-.65);
      else B(m.steel,x,y,z-d/2+.3,w-.65,.075,.5);
      for(let i=0;i<7;i++){
        const along=(i-3)*(east?d:w)/8;
        B([m.stallSage,m.stallTop,m.cloth,m.stallRed][(i+row)%4],east?x-w/2+.45:x+along,y+.24,east?z+along:z-d/2+.45,east?.46:.6,.26+((i*7+row*3)%4)*.05,east?.6:.46);
      }
    }
    const vendorX=east?faceX-.75:x-1.1,vendorZ=east?z+1:faceZ-.75;
    stallkeepers.push({id,stall:name,...stallkeeper(vendorX,vendorZ,east?Math.PI/2:0)});
    for(let i=0;i<6;i++){
      const along=(i-2.5)*(east?d:w)/7;
      const px=east?faceX+.04:x+along, pz=east?z+along:faceZ+.03;
      B(m.dark,px,1.05,pz,east?.57:1,.1,east?1:.57);
      if(kind==='produce'){
        for(let j=0;j<4;j++){
          const px2=px+(east?(j%2)*.14-.07:(j%2)*.28-.14), pz2=pz+(east?Math.floor(j/2)*.28-.14:Math.floor(j/2)*.14-.07);
          piece(new THREE.OctahedronGeometry(.19+(i%2)*.035),i%2?m.sage:m.red,px2,1.30,pz2,0,j*.6,.2);
          piece(new THREE.ConeGeometry(.045,.22,4),m.sage,px2,1.54,pz2,.2,0,.25);
        }
      }else if(kind==='food'){
        piece(new THREE.CylinderGeometry(.23,.15,.18,8),m.cream,px,1.22,pz);
        piece(new THREE.CylinderGeometry(.195,.195,.035,8),m.rust,px,1.32,pz);
        for(const side of [-1,1]) B(m.dark,px+side*.08,1.40,pz,.025,.3,.025);
      }else{
        B(i%2?m.steel:m.rust,px,1.33,pz,east?.35:.67,.42,east?.67:.35,.1*i);
        B(m.warm,east?px+.185:px,1.40,east?pz:pz+.185,east?.025:.36,.04,east?.36:.025);
      }
    }
    decal(kind==='food'?1:12,east?faceX+.13:x+w*.32,2.42,east?z-d*.32:faceZ+.13,east?1:1.3,1.3,east?Math.PI/2:0);
    canopy(x+.1,z+.1,w+1.8,d+1.8,5.15,tint.color.getHex(),.38);
    // Packed wares hang inside each stall's already solid footprint.
    for(let i=0;i<5;i++){
      const along=(i-2)*(east?d:w)/6;
      const px=east?faceX-.3:x+along, pz=east?z+along:faceZ-.3;
      B(m.dark,px,4.35,pz,.025,.9,.025);
      piece(new THREE.CylinderGeometry(.12,.2,.5,6),i%2?m.cloth:m.sage,px,3.75,pz,0,0,.12*(i-2));
    }
  }

  // These alternate sides of the route, so no sight line crosses the whole room.
  stall({id:'stall-salt-static',x:-49,z:27,w:10,d:8,face:'east',tint:m.stallRust,name:'SALT + STATIC',kind:'produce'});
  stall({id:'stall-hot-noodles',x:-64,z:35,w:9,d:9,face:'north',tint:m.stallSage,name:'HOT NOODLES / 24',kind:'food'});
  stall({id:'stall-second-orbit',x:-81,z:18,w:12,d:8,face:'north',tint:m.stallRed,name:'SECOND ORBIT',kind:'salvage'});
  stall({id:'stall-after-hours',x:-91,z:43,w:6,d:7,face:'east',tint:m.cloth,name:'AFTER HOURS',kind:'salvage'});

  // The threshold and the second elbow have overlapping, lower fabric ceilings.
  canopy(-37.7,30,10.5,23,6.8,'#b38d62',-.3);
  canopy(-55.8,37.5,5.2,11,6.25,'#9c7454',.45);
  canopy(-73.3,27,9,7,5.9,'#b3a687',-.35);
  L('THE EXCHANGE',-33.7,5.2,30,12,1.3,Math.PI/2,'#e9c48b','#352c28');
  L('REPAIRS  /  COMMON TABLE',-70.7,4.9,28,5.6,.75,Math.PI/2,'#d3d6ae','#33392f');

  // Shared tables provide a sheltered pause at the end of the busy street.
  S(m.dark,-90.7,.52,30.6,3.4,1.04,2.7);
  B(m.cream,-90.7,1.08,30.6,3.8,.14,3.1);
  for(const x of [-93,-88.4]){
    S(m.dark,x,.27,30.6,.75,.54,2.7);
    B(m.sage,x,.6,30.6,.86,.12,2.85);
  }
  for(const z of [28.2,33.1]){
    S(m.dark,-90.7,.27,z,3.4,.54,.8);
    B(m.sage,-90.7,.6,z,3.55,.12,.9);
  }
  for(let i=0;i<5;i++){
    const x=-92+i*.65;
    piece(new THREE.CylinderGeometry(.12,.1,.23,7),m.cream,x,1.29,30.4+(i%2)*.43);
    B(m.rust,x,1.19,30.2+(i%2)*.43,.45,.03,.33);
  }
  L('COMMON TABLE / NO PURCHASE REQUIRED',-98.5,4.2,29.8,12,.76,Math.PI/2,'#d1c49c','#303c35');
  for(const x of [-97.2,-83.8]) for(const z of [24,36]) S(m.steel,x,4.4,z,.17,8.8,.17);
  for(const z of [25.2,29,33.5]){
    B(m.dark,-90.5,6.8,z,14,.045,.045,.04);
    for(let i=0;i<7;i++){
      const x=-96.3+i*1.9,y=6.2-Math.sin(i/6*Math.PI)*.6;
      B(m.dark,x,(6.8+y)/2,z,.025,6.8-y,.025);
      piece(new THREE.CylinderGeometry(.14,.21,.42,6),i%2?m.cloth:m.cream,x,y,z);
      B(m.warm,x,y-.24,z,.14,.035,.14);
      glow?.point([x,y-.3,z],.55,'#e2cfab',.5);
    }
    // Each string of lanterns warms the paving beneath it.
    glow?.pool(-90.5,0,z,2.7,'#e0b47c',.1,5.6,.3);
  }
  // A high clerestory over the court is the market's only open-feeling ceiling.
  for(const x of [-97,-94,-91,-88,-85]){
    B(m.steel,x,10.5,30,.2,.4,14);
    B(m.warm,x+.3,10.3,30,.5,.045,10);
  }
  // Existing Borrowed Parts occupies the clear pocket at(-79,36.2).
  for(const z of [33,39.5]) B(m.steel,-79,4.6,z,9,.13,.13);
  // The posts stop under the rail (y 4.535) instead of sharing its faces.
  B(m.dark,-83.3,2.2675,39.5,.13,4.535,.13);
  B(m.dark,-74.7,2.2675,39.5,.13,4.535,.13);
  canopy(-79,36.2,8.8,6.4,5.6,'#878a69',.15);

  const routes = [
    [[-36,30],[-41,35],[-56.5,35],[-56.5,26],[-72,26],[-72,42.5],[-55,42.5],[-55,36],[-41,36],[-36,30]],
    [[-72,42.5],[-85,42.5],[-85,26],[-94,26],[-94.5,33],[-94.5,35],[-86,35],[-85,39],[-85,42.5],[-72,42.5]],
  ];
  // Worn utility strips follow the bends, in contrast to the concourse's lanes.
  for(const route of routes) for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],dx=b[0]-a[0],dz=b[1]-a[1];
    B(m.cream,(a[0]+b[0])/2,.018,(a[1]+b[1])/2,.045,.025,Math.hypot(dx,dz),Math.atan2(dx,dz));
  }
  // Only the court gets broad pavers; the winding street remains patched metal.
  for(let x=-97;x<=-85;x+=2) for(let z=24;z<=35;z+=2){
    B(m.dark,x,.006,z,1.96,.01,.035);
    B(m.dark,x,.006,z,.035,.01,1.96);
  }
  for(const [material,geometries] of geometryBatches){
    const merged=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());
    G(merged,material,0,0,0);
  }
  Object.values(personGeometry).forEach(geometry=>geometry.dispose());
  const sails=mergeGeometries(canopies);canopies.forEach(g=>g.dispose());
  G(sails,fabric,0,0,0);

  return {
    id:'market',surfaces:[{polygon:footprint,height:0}],
    spawn:{position:[-38,1.75,30],yaw:Math.PI/2},
    terminal:{x:-73,z:46},routes,resources,stallkeepers,
    landmarks:[
      {title:'The Common Table',x:-90.7,z:30.6,radius:5,text:'No minimum purchase. No assigned seats. A thousand arguments have ended here over someone else’s soup.'},
      {title:'Salt + Static',x:-41.5,z:27,radius:3,text:'Preserved fruit, transit salt, and a green ingredient whose customs classification changes every week.'},
    ],
    stats:{boxInstances:boxes,solidFootprints:solids,labels,customDrawCalls,triangles:boxes*12+customTriangles+labels*2,closedRoutes:routes.length,stallkeepers:vendorCount},
  };
}
