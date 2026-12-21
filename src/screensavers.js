(() => {
  'use strict';
  const tau = 2*Math.PI;
  const random = n => Math.random()*n;
  function surface(canvas) {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    const scale=Math.min(devicePixelRatio,1920/w,1440/h);
    canvas.width=Math.round(w*scale);
    canvas.height=Math.round(h*scale);
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.scale(scale,scale);
    return {ctx,w,h};
  }

  // Small hand-drawn sprites double as the Finder icon. The wings fold at
  // the wrist half a beat after the shoulders change direction.
  function sprite(c,phase,kind,head) {
    const path=(d,colour,edge)=>{
      const p=new Path2D(d);
      c.fillStyle=colour;
      c.fill(p);
      if(edge) { c.strokeStyle=edge; c.stroke(p); }
    };
    const metal=(x,y,colours)=>{
      const g=c.createLinearGradient(0,0,x,y);
      colours.forEach((colour,i)=>g.addColorStop(i/(colours.length-1),colour));
      return g;
    };
    function wing(side) {
      c.save();
      c.scale(side,1);
      c.translate(19,-2);
      c.rotate(-.38+.68*Math.sin(phase));
      path('M-2 5 Q1 -6 16 -7 L20 3 Q12 14 1 11Z','#a4b8e3','#243053');
      c.translate(12,-2);
      c.rotate(.38*Math.sin(phase-.9));
      path('M-9 2 Q-2 -5 8 -5 Q19 -6 27 -13 Q27 -4 19 0 L23 -1 Q21 6 14 7 L17 8 Q10 16 -5 12Z','#8298bf','#172348');
      path('M-9 2 Q-1 -6 8 -5 Q20 -7 26 -12 Q24 -3 12 0 L-3 4Z','#fff');
      path('M-4 5 Q12 2 21 -1 Q18 5 8 6 L-3 8Z','#f1f5ff');
      path('M-2 10 L15 7 Q10 12 -4 12Z','#d8e7ff');
      c.restore();
    }
    function bread() {
      path('M-14 -7 C-24 -22 23 -24 14 -7 L14 15 Q14 18 10 18 H-10 Q-14 18 -14 15Z','#bd591a','#62290e');
      path('M-11 -8 C-21 -20 20 -21 11 -8 V14 H-11Z','#ffcc69','#ffecad');
      path('M-9 -5 Q0 -12 9 -6 L8 9 L-8 11Z','#ea9b39');
      path('M-5 -2 L2 -5 L6 0 L-1 4Z','#fff799','#ffdb45');
    }
    if(kind==='bread') { bread(); return; }
    wing(-1);
    if(kind==='head') {
      c.drawImage(head,-29,-26,58,54);
    } else {
      c.save();
      c.translate(0,-8-8*Math.max(0,Math.cos(phase/2))**6);
      c.rotate(-.12);
      bread();
      c.restore();
      path('M-27 -6 Q-27 -16 -13 -16 H17 Q27 -16 27 -5 V17 L16 23 H-22 L-27 19Z',
        metal(0,22,['#fff','#c1d2de','#718399','#394250']),'#151c31');
      path('M-26 -4 Q-26 -13 -18 -13 H7 Q15 -13 15 -4 V18 H-26Z',
        metal(0,19,['#efffff','#98b4cb','#51627e','#34445c','#8294ad','#effaff']),'#26334d');
      path('M-25 -4 Q-24 -12 -17 -12 H7 Q12 -11 13 -5 L-19 -1Z','#fff');
      path('M-25 1 L14 -3 V1 L-25 6Z','#77c4d3');
      path('M-25 6 L14 1 V3 L-25 8Z','#20485e');
      path('M-20 -13 L-14 -15 H12 L8 -13Z','#202736');
      path('M16 -3 Q16 -11 22 -10 Q26 -10 26 -3 V16 L16 19Z','#8593aa');
      path('M19 -4 H22 V9 H19Z','#152137');
      path('M18 2 L27 0 L29 4 L19 6Z','#ea391a','#5b1b17');
      path('M18 2 L26 1 L27 2 L19 4Z','#ffaf61');
      path('M-27 17 H15 L27 14 V18 L15 22 H-27Z','#182033');
      path('M-23 22 H-16 V25 H-23Z M6 22 H13 V25 H6Z','#4e5a68');
      path('M-13 9 L-5 5 L3 8 L-5 13Z','#ffe194','#7d4724');
      path('M-9 9 L-5 7 L-1 9 L-5 11Z','#d43128');
    }
    wing(1);
  }
  const icon=document.querySelector('#toast-launch canvas').getContext('2d');
  icon.translate(56,49);
  sprite(icon,-.55,'toaster');

  function flight(canvas,cameo) {
    const {ctx,w,h}=surface(canvas);
    ctx.imageSmoothingEnabled=false;
    // Cache the flap cycle once. The flock moves continuously between poses.
    function poses(kind,head) {
      return Array.from({length:kind==='bread'?1:24},(_,i)=>{
        const frame=document.createElement('canvas');
        frame.width=128; frame.height=120;
        const c=frame.getContext('2d');
        c.translate(64,60);
        sprite(c,i*tau/12,kind,head);
        return frame;
      });
    }
    const frames={toaster:poses('toaster'),bread:poses('bread')};
    const cols=Math.ceil(w/275)+1, rows=Math.ceil(h/210)+1;
    const flock=Array.from({length:cols*rows},(_,i)=>{
      const scale=.8+random(.75);
      return {x:(i%cols+.2+random(.45))*(w+200)/cols-100,
        y:(Math.floor(i/cols)+random(.55))*(h+200)/rows-100,
        scale, phase:random(24), kind:i%4===1?'bread':'toaster'};
    }).sort((a,b)=>a.scale-b.scale);
    return dt=>{
      ctx.clearRect(0,0,w,h);
      const head=cameo();
      if(head) {
        frames.head ??= poses('head',head);
        flock.push({kind:'head',x:w+90,y:h*.18,scale:1.5,phase:0});
      }
      for(const bird of flock) {
        const {kind,scale}=bird;
        bird.x-=dt*scale*93;
        bird.y+=dt*scale*(kind==='head'?Math.min(38,50*h/w):42);
        bird.phase+=dt*13;
        if(bird.x < -100) {
          if(kind==='head') { flock.pop(); break; }
          bird.x=w+100;
        }
        if(bird.y>h+100) bird.y=-100;
        const angle=bird.phase*tau/12;
        ctx.save();
        ctx.translate(Math.round(bird.x),Math.round(bird.y+5*Math.cos(angle)));
        ctx.rotate(kind==='bread' ? bird.phase*.088 : -.08+.065*Math.sin(angle));
        ctx.scale(scale,scale);
        const set=frames[kind];
        ctx.drawImage(set[Math.floor(bird.phase)%set.length],-64,-60);
        ctx.restore();
      }
      return true;
    };
  }

  function rain(canvas,cameo) {
    const {ctx,w,h}=surface(canvas);
    // Pre-render a glyph atlas so the perspective pass only scales bitmaps.
    const glyphs='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ<>#$%+*=/?:アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホ';
    const atlas=document.createElement('canvas');
    atlas.width=glyphs.length*32; atlas.height=96;
    const brush=atlas.getContext('2d');
    brush.font='bold 24px monospace';
    brush.textAlign='center';
    ['#00ee53','#daffde','#64ff9d'].forEach((colour,row)=>{
      brush.fillStyle=colour;
      brush.shadowBlur=row===1?8:3;
      brush.shadowColor='#00ff55';
      for(let i=0;i<glyphs.length;i++) brush.fillText(glyphs[i],i*32+16,row*32+25);
    });
    function glyph(i,row,x,y,size,alpha) {
      ctx.globalAlpha=Math.min(1,alpha);
      ctx.drawImage(atlas,i*32,row*32,32,32,x,y,size,size);
    }
    const streams=Array.from({length:Math.ceil(w/6)},()=>({
      x:random(1.6)-.8, y:random(1.8)-.9, z:.4+random(2.6),
      speed:.12+random(.3), length:10+Math.floor(random(30)),
      letters:Array.from({length:40},()=>Math.floor(random(glyphs.length)))
    }));
    let time=0, mask, glow, flash=-10, lastPaint=-1/30;
    function face(head) {
      const portrait=document.createElement('canvas');
      portrait.width=80; portrait.height=74;
      const g=portrait.getContext('2d',{willReadFrequently:true});
      g.drawImage(head,0,0,80,74);
      const image=g.getImageData(0,0,80,74);
      const pixels=image.data;
      mask=[];
      for(let i=0;i<pixels.length;i+=4) {
        if(pixels[i+3]<128) continue;
        const luminance=(pixels[i]+pixels[i+1]*2+pixels[i+2])/1020;
        const value=Math.max(.03,Math.min(1,(luminance-.31)*1.8));
        mask.push({x:i/4%80-40,y:Math.floor(i/320)-37,value,seed:Math.floor(random(glyphs.length))});
        pixels[i]=0;
        pixels[i+1]=value*110;
        pixels[i+2]=value*42;
      }
      g.putImageData(image,0,0);
      glow=portrait;
      flash=time;
    }
    return dt=>{
      time+=dt;
      if(time-lastPaint<.032) return true;
      dt=time-lastPaint;
      lastPaint=time;
      ctx.clearRect(0,0,w,h);
      const head=cameo();
      if(head) face(head);
      const age=time-flash, fade=Math.max(0,Math.min(1,age*2,(3.2-age)*1.6));
      for(const s of streams) {
        s.z-=dt*.105;
        s.y+=s.speed*dt;
        if(s.z<.38) { s.z=3; s.x=random(1.6)-.8; }
        const size=22/s.z;
        const x=w*(.5+(s.x+.045*Math.sin(time*.35))/s.z);
        let y=h*(.5+s.y/s.z);
        if(y-size*s.length>h) { s.y=-.55*s.z; y=-size; s.x=random(1.6)-.8; }
        if(x < -size || x>w || y < -size) continue;
        if(random(1)<dt*12) s.letters[Math.floor(random(s.length))]=Math.floor(random(glyphs.length));
        const brightness=Math.min(1,1.2/s.z)*(1-.88*fade);
        for(let j=0;j<s.length && y>=-size;j++,y-=size) {
          if(y>h) continue;
          glyph(s.letters[j],j===0?1:j<3?2:0,x,y,size,brightness*(1-j/s.length));
        }
      }
      if(fade) {
        const size=Math.min(w,h)*(.009+age*.00055);
        ctx.globalAlpha=fade;
        ctx.drawImage(glow,(w-80*size)/2,(h-74*size)/2,80*size,74*size);
        for(const p of mask) {
          glyph((p.seed+Math.floor(time*7))%glyphs.length,p.value>.88?2:0,
            w/2+p.x*size,h/2+p.y*size,size*1.28,fade*p.value);
        }
      }
      return true;
    };
  }

  function register(id,name,scene) {
    const launcher=document.getElementById(id+'-launch');
    launcher.addEventListener('click',activation=>{
      if (!launcher.getClientRects().length) return;
      const screen=document.createElement('dialog');
      screen.id=id+'-screen';
      screen.className='saver-screen';
      screen.setAttribute('aria-label',name+' screensaver. Move the pointer or press any key to exit.');
      const canvas=document.createElement('canvas');
      screen.append(canvas);
      document.body.append(screen);
      screen.showModal();
      const head = new Image();
      head.src = document.querySelector('.angry-canvas').dataset.portrait;
      let last=performance.now(), frame, next=last+45000+Math.random()*75000;
      // Keep the timer across restarts of the same scene, including resizes.
      function cameo() {
        if (last<next || !head.naturalWidth) return null;
        next=last+60000+Math.random()*90000;
        return head;
      }
      let tick=scene(canvas,cameo);
      function animate(now) {
        if(!tick(Math.min(.06,(now-last)/1000))) tick=scene(canvas,cameo);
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
      window.addEventListener('resize',()=>{ tick=scene(canvas,cameo); },options);
    });
  }

  register('pipes','Pipes',window.NathanPipes);
  register('toast','After Dark',flight);
  register('matrix','GLMatrix',rain);
})();
