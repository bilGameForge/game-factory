// Screen-space ground coordinates, in logical pixels. Timestep in seconds.
export const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
export function follow(camera,actor,dt,width,height,mapWidth,mapHeight) {
  for(const [axis,size,limit] of [['x',width,mapWidth],['y',height,mapHeight]]) {
    const target = size>=limit ? limit/2 : clamp(actor[axis],size/2,limit-size/2);
    camera[axis] += (target-camera[axis])*(1-Math.exp(-9*dt));
  }
}

export function breeze(random=Math.random) {
  let start=2, duration=3, force=1;
  return (time,x)=>{
    if(time>start+duration+2){
      start=time+2+random()*7;
      duration=2+random()*3;
      force=(random()<.5?-1:1)*(.6+random()*.6);
    }
    const phase=(time-start-(x%800)/400)/duration;
    if(phase<0 || phase>1) return 0;
    return force*Math.sin(phase*Math.PI)**2*(1+.24*Math.sin(phase*24));
  };
}

// Horizontal strips with optional directional rows, aligned at the feet.
export function spriteBank(specs,base) {
  const sheets = new Map();
  for(const [key,s] of Object.entries(specs)) {
    const img=new Image();
    img.onload=()=>{
      if(img.width>=s.width*s.frames && img.height>=s.height*(s.rows?.length||1))
        sheets.set(key,{img,s});
      else console.warn('Check sprite dimensions:',key);
    };
    img.onerror=()=>console.warn('Missing sprite:',key);
    img.src=new URL(s.file,base);
  }
  return (ctx,key,time,facing='right')=>{
    const sheet=sheets.get(key);
    if(!sheet) return false;
    const {img,s}=sheet;
    const frame=Math.floor(time*s.fps)%s.frames;
    const row=s.rows?.indexOf(facing)??-1;
    ctx.save();
    if(row<0 && facing==='left') ctx.scale(-1,1);
    ctx.drawImage(img,frame*s.width,Math.max(0,row)*s.height,s.width,s.height,
      -Math.floor(s.width/2),-s.height,s.width,s.height);
    ctx.restore();
    return true;
  };
}
