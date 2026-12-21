(() => {
  'use strict';
  const launcher = document.getElementById('pipes-launch');
  const directions = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  const colours = [[255,33,14],[32,230,70],[31,107,255],[255,178,10],[215,33,249],[15,216,233]];
  const pick = list => list[Math.floor(Math.random()*list.length)];
  const add = (p,d,k=1) => p.map((v,i)=>v+d[i]*k);

  // Orthographic software renderer. Retain depth between frames so that a new
  // pipe can grow behind an old one without redrawing the entire scene.
  function renderer(canvas) {
    const scale = Math.min(devicePixelRatio, 1920/canvas.clientWidth, 1440/canvas.clientHeight);
    const w = canvas.width = Math.round(canvas.clientWidth*scale);
    const h = canvas.height = Math.round(canvas.clientHeight*scale);
    const ctx = canvas.getContext('2d',{alpha:false});
    const image = ctx.createImageData(w,h), pixels = image.data;
    const depth = new Float32Array(w*h).fill(-Infinity);
    const unit = Math.max(12,Math.min(w,h)/12);
    const radius = unit*.215;
    const yaw = pick([-1,1])*(.22+Math.random()*.28), pitch = .18+Math.random()*.26;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    function project([x,y,z]) {
      const back = z*cy - x*sy;
      return [w/2+unit*(x*cy+z*sy), h/2+unit*(y*cp-back*sp), unit*(y*sp+back*cp)];
    }
    function fits(point) {
      const [x,y] = project(point);
      const margin = radius*1.45;
      return Math.abs(point[2])<=4 && x>=margin && x<w-margin && y>=margin && y<h-margin;
    }
    // A segment is a sphere swept along a line. Find its front surface at
    // each covered pixel, then light the normal with a glossy white highlight.
    function draw(a,b,colour,thickness=1) {
      const [x,y,z] = project(a), [ex,ey,ez] = project(b);
      const dx=ex-x, dy=ey-y, dz=ez-z, r=radius*thickness;
      const length=Math.hypot(dx,dy), ux=length ? dx/length : 1, uy=length ? dy/length : 0;
      const slope=length ? dz/Math.hypot(length,dz) : 0;
      const left=Math.max(0,Math.floor(Math.min(x,ex)-r)), right=Math.min(w,Math.ceil(Math.max(x,ex)+r));
      const top=Math.max(0,Math.floor(Math.min(y,ey)-r)), bottom=Math.min(h,Math.ceil(Math.max(y,ey)+r));
      for(let j=top;j<bottom;j++) for(let i=left;i<right;i++) {
        const u=i-x, v=j-y, cross=u*uy-v*ux;
        if (cross*cross>r*r) continue;
        const along=u*ux+v*uy+slope*Math.sqrt(r*r-cross*cross);
        const t=length ? Math.max(0,Math.min(1,along/length)) : 0;
        const nx=(u-dx*t)/r, ny=(v-dy*t)/r, nz2=1-nx*nx-ny*ny;
        if(nz2<0) continue;
        const nz=Math.sqrt(nz2), front=z+dz*t+r*nz, index=j*w+i;
        if(front<=depth[index]) continue;
        depth[index]=front;
        const light=Math.max(0,-.37*nx-.58*ny+.72*nz);
        const shine=205*Math.max(0,-.2*nx-.32*ny+.926*nz)**28;
        const fill=Math.max(0,.7*nx+.55*ny+.3*nz);
        const intensity=(.17+.89*light+.25*fill+.16*(1-nz)) * Math.min(1,.9+front/(32*unit));
        const offset=index*4;
        pixels[offset]=colour[0]*intensity+shine;
        pixels[offset+1]=colour[1]*intensity+shine;
        pixels[offset+2]=colour[2]*intensity+shine;
        pixels[offset+3]=255;
      }
      ctx.putImageData(image,0,0,left,top,right-left,bottom-top);
    }
    return {draw,fits,columns:Math.floor(w/unit),rows:Math.floor(h/unit)};
  }

  function scene(canvas) {
    const {draw,fits,columns,rows} = renderer(canvas);
    const used = new Set();
    let shade = Math.floor(Math.random()*colours.length);
    const free = p => fits(p) && !used.has(p.join());
    function start(lane) {
      for(let n=0;n<40;n++) {
        const p = [Math.round((Math.random()-.5)*columns*.84),
          Math.round((Math.random()-.5)*rows*.84),Math.floor(Math.random()*7)-3];
        // Spread the opening tips along the longer dimension of the screen.
        if (lane !== undefined && n<20) {
          const axis=columns>=rows ? 0 : 1;
          p[axis]=Math.round((lane+Math.random()-.5)*Math.max(columns,rows)*.28);
        }
        if (!free(p)) continue;
        const d = pick(directions.slice(0,4).filter(dir=>free(add(p,dir))));
        if (!d) continue;
        used.add(p.join());
        used.add(add(p,d).join());
        const colour = colours[shade++ % colours.length];
        draw(p,add(p,d,.5),colour);
        return {p,d,colour,t:1};
      }
    }
    // Each turn runs from the midpoint of the incoming edge to the midpoint
    // of the outgoing one. Reserve the next cell before another pipe can take it.
    function advance(pipe,dt) {
      const {colour} = pipe;
      if (pipe.t>=1) {
        const incoming=pipe.d, centre=add(pipe.p,incoming);
        const choices=directions.filter(d=>free(add(centre,d)));
        if (!choices.length) {
          draw(add(centre,incoming,-.5),centre,colour);
          return start();
        }
        const next=choices.includes(incoming) && Math.random()<.55 ? incoming : pick(choices);
        used.add(add(centre,next).join());
        pipe.p=centre;
        pipe.d=next;
        pipe.t=0;
        const turn=next!==incoming;
        const joint=turn && Math.random()<.16;
        pipe.point = t => {
          if (!turn) return add(centre,next,t-.5);
          if (joint) return add(centre,t<.5 ? incoming : next,t-.5);
          const angle=t*Math.PI/2;
          return add(add(centre,incoming,(Math.sin(angle)-1)/2),next,(1-Math.cos(angle))/2);
        };
        pipe.turn=turn;
        pipe.joint=joint;
      }
      const end=Math.min(1,pipe.t+dt);
      while(pipe.t<end) {
        const t=pipe.turn ? Math.min(end,pipe.t+.04) : end;
        if(pipe.joint && pipe.t<.5 && t>=.5) draw(pipe.p,pipe.p,colour,1.38);
        draw(pipe.point(pipe.t),pipe.point(t),colour);
        pipe.t=t;
      }
      return pipe;
    }
    let heads = [-1,0,1].map(start).filter(Boolean);
    return dt => {
      heads = heads.map((pipe,i)=>advance(pipe,dt*(4+i*.48))).filter(Boolean);
      return heads.length && used.size<columns*rows*1.4;
    };
  }

  launcher.addEventListener('click',activation=>{
    if (!launcher.getClientRects().length) return;
    const screen=document.createElement('dialog');
    screen.id='pipes-screen';
    screen.setAttribute('aria-label','Pipes screensaver. Move the pointer or press any key to exit.');
    const canvas=document.createElement('canvas');
    screen.append(canvas);
    document.body.append(screen);
    screen.showModal();
    let tick=scene(canvas), frame, last=performance.now();
    function animate(now) {
      if(!tick(Math.min(.06,(now-last)/1000))) tick=scene(canvas);
      last=now;
      frame=requestAnimationFrame(animate);
    }
    frame=requestAnimationFrame(animate);
    const events=new AbortController();
    function exit(event) {
      if (event.type==='keydown' && event.repeat) return;
      // Some browsers report a stationary pointer again when the modal opens.
      if (event.type==='pointermove' && activation.detail &&
          event.clientX===activation.clientX && event.clientY===activation.clientY) return;
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      events.abort();
      cancelAnimationFrame(frame);
      screen.close();
      screen.remove();
    }
    const options={capture:true,signal:events.signal};
    for(const type of ['pointermove','pointerdown','keydown','wheel','blur'])
      window.addEventListener(type,exit,{...options,passive:false});
    screen.addEventListener('cancel',exit,options);
    document.addEventListener('nathan:themechange',exit,options);
    window.addEventListener('resize',()=>{ tick=scene(canvas); },options);
  });
})();
