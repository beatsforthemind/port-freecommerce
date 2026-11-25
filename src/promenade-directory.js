import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {PROMENADE_SHOPS} from './data/promenade-shops.js';

// The catalogue itself is plain data, kept apart so that it can be read without the renderer.
export {PROMENADE_SHOPS};

/** One static atlas and one opaque draw for all storefronts and counter notices. */
export function createPromenadeSigns({group,shops=PROMENADE_SHOPS,height=7.625}) {
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
  const ctx=canvas.getContext('2d');
  const tileWidth=512,tileHeight=128,mainHeight=96;
  const geometries=[],scratch=new THREE.Object3D();
  function fitText(value,x,y,size,maxWidth,scaleX=1,color='#e4ddc6') {
    ctx.save();ctx.translate(x,y);ctx.scale(scaleX,1);ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=`600 ${size}px "Space Grotesk", sans-serif`;
    const measured=ctx.measureText(value).width;
    if(measured>maxWidth/scaleX)ctx.font=`600 ${size*maxWidth/(scaleX*measured)}px "Space Grotesk", sans-serif`;
    ctx.fillStyle=color;ctx.fillText(value,0,0);ctx.restore();
  }
  function glyphStrip(index) {
    ctx.strokeStyle='#9ba99a';ctx.lineWidth=1.2;
    for(let i=0;i<8;i++){
      const x=398+i*11,y=83,mask=(index*17+i*13+7)%8;
      ctx.beginPath();ctx.moveTo(x,y+3);ctx.lineTo(x,y-4);
      if(mask&1){ctx.moveTo(x-3,y-3);ctx.lineTo(x+3,y-3);}
      if(mask&2){ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);}
      if(mask&4){ctx.moveTo(x,y+3);ctx.lineTo(x+4,y);}
      ctx.stroke();
    }
  }
  function panel(index,row,x,y,z,w,h,rotation) {
    const geometry=new THREE.PlaneGeometry(w,h),uv=geometry.attributes.uv;
    const tx=index%4*tileWidth,ty=Math.floor(index/4)*tileHeight+(row?mainHeight:0),th=row?tileHeight-mainHeight:mainHeight,gutter=1.5;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(tx+gutter+uv.getX(i)*(tileWidth-2*gutter))/canvas.width,1-(ty+gutter+(1-uv.getY(i))*(th-2*gutter))/canvas.height);
    scratch.position.set(x,y,z);scratch.rotation.set(0,rotation,0);scratch.scale.set(1,1,1);scratch.updateMatrix();geometry.applyMatrix4(scratch.matrix);geometries.push(geometry);
  }
  shops.forEach((shop,index)=>{
    const x=index%4*tileWidth,y=Math.floor(index/4)*tileHeight;
    ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,tileWidth,tileHeight);ctx.clip();
    ctx.fillStyle=index%3===0?'#283633':index%3===1?'#202d31':'#332f2a';ctx.fillRect(0,0,tileWidth,mainHeight);
    ctx.fillStyle=shop.accent;ctx.fillRect(0,0,tileWidth,4);ctx.fillRect(16,14,4,49);
    const signWidth=shop.width-.3,scaleX=tileWidth*1.16/(mainHeight*signWidth);
    fitText(shop.signName||shop.name.toUpperCase(),256,37,31,466,scaleX,shop.accent);
    fitText(shop.tagline,256,65,13,466,scaleX);
    ctx.font='10px sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#b8c0ab';ctx.fillText(`PSF / DECK 02 / ${shop.side<0?'W':'E'}${String(index%16+1).padStart(2,'0')}`,22,84);
    glyphStrip(index);
    ctx.fillStyle=shop.accent;ctx.fillRect(0,mainHeight,tileWidth,tileHeight-mainHeight);
    const fasciaWidth=Math.min(shop.width-1,2.8),fasciaScale=tileWidth*.7/((tileHeight-mainHeight)*fasciaWidth);
    fitText(shop.specialty,256,mainHeight+16,12,474,fasciaScale,'#1c2c2d');
    ctx.restore();
    const rotation=-shop.side*Math.PI/2;
    panel(index,0,shop.side*27.03,height+3.3,shop.z,signWidth,1.16,rotation);
    panel(index,1,shop.side*27.025,height+.65,shop.z,fasciaWidth,.7,rotation);
  });
  const atlas=new THREE.CanvasTexture(canvas);atlas.colorSpace=THREE.SRGBColorSpace;atlas.anisotropy=4;
  const material=new THREE.MeshBasicMaterial({map:atlas});
  const geometry=mergeGeometries(geometries);geometries.forEach(item=>item.dispose());
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Deck 02 / thirty-two independent shop signs';mesh.matrixAutoUpdate=false;group.add(mesh);
  let disposed=false;
  return {stats:{signedBusinesses:shops.length,signDrawCalls:1,signTriangles:shops.length*4,signTextures:1,signAtlasWidth:canvas.width,signAtlasHeight:canvas.height,animatedSignTextures:0},
    // A standalone preview can dispose this resource explicitly. The integrated
    // station owns these same resources through its normal traversal instead.
    dispose(){if(disposed)return;disposed=true;mesh.removeFromParent();geometry.dispose();material.dispose();atlas.dispose();},
  };
}
