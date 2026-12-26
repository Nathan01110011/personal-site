(() => {
  'use strict';
  const {Engine,Bodies,Body,Composite,Events,Vector,Sleeping,Vertices,Collision} = window.Matter;
  const app = document.querySelector('.angry-app'), canvas = app.querySelector('canvas'), ctx = canvas.getContext('2d');
  const status=app.querySelector('.angry-state'), scoreLabel=app.querySelector('.angry-score'), shotsLabel=app.querySelector('.angry-shots');
  const fireButton=app.querySelector('.angry-fire'), banner=app.querySelector('.angry-banner');
  const nextButtons=app.querySelectorAll('.angry-next, .angry-banner-next');
  const angleInput=app.querySelector('.angry-angle'),powerInput=app.querySelector('.angry-power');
  const levelSelect=app.querySelector('.angry-level-select');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  // Scale the source portrait once instead of resampling it on every drag.
  const portrait = document.createElement('canvas');
  const photo = new Image();
  photo.addEventListener('load', () => {
    portrait.height = 256;
    portrait.width = Math.round(portrait.height * photo.naturalWidth / photo.naturalHeight);
    const sprite = portrait.getContext('2d');
    sprite.imageSmoothingQuality = 'high';
    sprite.drawImage(photo, 0, 0, portrait.width, portrait.height);
    if (active) draw();
  });
  portrait.width = 0;
  photo.src = canvas.dataset.portrait;
  // These small stacks must keep reacting to gravity when their support moves away.
  const engine=Engine.create({enableSleeping:false,positionIterations:8,velocityIterations:8});
  let active=false,frame=0,lastTime=0,accumulator=0,W=600,H=900,scale=1,viewW=0,viewH=0;
  let level=0,score=0,shots=4,head=null,drag=null,launched=false,shotTime=0,settledTime=0,playingTime=0,won=false;
  let anchor={x:110,y:740},bugs=[],particles=[],trail=[];
  const levels=[
    {name:'Bug bash',hint:'Bring down the server stack.',sky:['#82d2ec','#f2e9b7'],build(t){tower(t);bug(t+74,floor()-22);rectangle(t-78,floor()-26,35,50,'server');}},
    {name:'Patch Tuesday',hint:'Two towers, two problems.',sky:['#a4d9f0','#fce3b0'],build(t){tower(t-43,150);rectangle(t+60,floor()-40,44,80,'server');bug(t+60,floor()-102);}},
    {name:'Release day',hint:'Watch for the bug hiding low.',sky:['#f4b391','#ffe6b5'],build(t){tower(t-35,180);rectangle(t+62,floor()-55,38,110,'server');bug(t+62,floor()-132);bug(t-108,floor()-22);}},
    {name:'Glass house',hint:'Blue glass shatters on impact.',sky:['#a7e3ee','#e1f7ed'],build(t){
      rectangle(t-54,floor()-65,16,130,'glass');rectangle(t+54,floor()-65,16,130,'glass');
      rectangle(t,floor()-138,140,16,'glass');bug(t+26,floor()-168);bug(t-20,floor()-22);
    }},
    {name:'Domino deployment',hint:'Tip the first post and start a chain reaction.',sky:['#c4c6f1','#ffe1b9'],build(t){
      for(let i=0;i<5;i++)rectangle(t-110+i*52,floor()-70,16,140);
      for(const x of [t-110,t-6,t+98])bug(x,floor()-162);
    }},
    {name:'Bridge outage',hint:'Take out a support, or hit the red crate underneath.',sky:['#8fc8e1','#e8d6b0'],build(t){
      rectangle(t-98,floor()-57,20,114);rectangle(t+70,floor()-57,20,114);
      rectangle(t-14,floor()-122,208,16);bug(t-63,floor()-152);bug(t+35,floor()-152);bug(t+14,floor()-22);
      rectangle(t-55,floor()-23,44,46,'tnt');
    }},
    {name:'Rock and roll',hint:'Knock the boulder off its glass perch.',sky:['#f3c18a','#fff0be'],build(t){
      // An anchored glass plinth holds the rock until an impact shatters it.
      Body.setStatic(rectangle(t-92,floor()-76,76,152,'glass'),true);
      const rock=Bodies.circle(t-92,floor()-183,30,{density:.006,friction:.7,restitution:.08});
      rock.plugin={type:'boulder',r:30};Composite.add(engine.world,rock);
      bug(t+8,floor()-22);bug(t+94,floor()-22);rectangle(t+51,floor()-20,32,40,'tnt');
    }},
    {name:'Firewall fortress',hint:'Heavy stone cover. The red crate is the weak spot.',sky:['#596f9e','#b7b4d8'],build(t){
      rectangle(t-88,floor()-70,18,140);rectangle(t+84,floor()-70,24,140,'stone');
      rectangle(t-2,floor()-150,210,20,'stone');bug(t+38,floor()-182);bug(t+26,floor()-22);
      rectangle(t-48,floor()-23,44,46,'tnt');
    }},
  ];
  const best = levels.map((entry, i) => {
    levelSelect.append(document.createElement('option'));
    try {
      const value = Number(localStorage.getItem('angry.best.' + i));
      if ([1,2,3].includes(value)) return value;
    } catch {}
    return 0;
  });
  function showRecord(i) {
    const option = levelSelect.options[i];
    option.value = String(i);
    option.textContent = (i+1)+' / '+levels.length+' · '+levels[i].name + (best[i] ? '  ' + '★'.repeat(best[i]) : '');
  }
  levels.forEach((_,i) => showRecord(i));
  function awardStars() {
    const stars = Math.max(1,shots);
    if (stars > best[level]) {
      best[level] = stars;
      showRecord(level);
      try { localStorage.setItem('angry.best.' + level,String(stars)); } catch {}
    }
    const row = banner.querySelector('.angry-stars');
    row.textContent = '★'.repeat(stars) + '☆'.repeat(3-stars);
    row.setAttribute('aria-label',stars+' of 3 stars');
    return stars;
  }
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const floor=()=>H-48;
  function rectangle(x,y,w,h,type='wood') {
    const body=Bodies.rectangle(x,y,w,h,{friction:.6,restitution:.05,density:({server:.002,stone:.004,glass:.0007})[type]||.001});
    body.plugin={type,w,h};Composite.add(engine.world,body);return body;
  }
  function bug(x,y) {
    const body=Bodies.circle(x,y,22,{friction:.6,restitution:.05,density:.001});
    body.plugin={type:'bug',home:{x,y}};bugs.push(body);Composite.add(engine.world,body);
  }
  function tower(x,tall=110) {
    rectangle(x-44,floor()-tall/2,17,tall);rectangle(x+44,floor()-tall/2,17,tall);
    rectangle(x,floor()-tall-7,120,14);rectangle(x,floor()-tall-38,42,48,'server');
    bug(x,floor()-tall-84);
  }
  // Convex outline traced from the visible portrait at its in-game height.
  const headHeight = 78, launchSpin = .04;
  const outline = [
    [-27,-15],[-25,-24],[-19,-32],[-10,-36],[2,-38],[10,-35],
    [20,-26],[24,-15],[26,-4],[27,16],[24,25],[16,36],
    [10,38],[2,36],[-9,30],[-23,13],[-26,6]
  ].map(([x,y])=>({x,y}));
  const centre = Vertices.centre(outline);
  const reach = Math.max(...outline.map(p=>Math.hypot(p.x-centre.x,p.y-centre.y)));
  // Keep the original launch mass so the same shots can still topple towers.
  const makeHead = (x,y) => Bodies.fromVertices(x,y,[outline.slice()],{
    restitution:.24, friction:.6, frictionAir:.004, density:24/Vertices.area(outline)
  });
  const preview = makeHead(0,0); // Never added to the physics world.
  function newHead() {
    head=makeHead(anchor.x,anchor.y);
    Body.setStatic(head,true);
    head.plugin={type:'head'};Composite.add(engine.world,head);
    launched=false;shotTime=0;settledTime=0;trail=[];fireButton.disabled=shots===0||won;
  }
  function reset() {
    Composite.clear(engine.world,false);Engine.clear(engine);bugs=[];particles=[];drag=null;score=0;shots=4;won=false;playingTime=0;
    skylineDirty = true;
    banner.querySelector('.angry-stars').textContent = '';
    banner.querySelector('.angry-stars').removeAttribute('aria-label');
    banner.hidden=true;fireButton.hidden=false;
    nextButtons.forEach(button=>button.hidden=true);
    anchor={x:W*.18,y:floor()-145};
    const ground=Bodies.rectangle(W/2,H-23,W+240,50,{isStatic:true,friction:.85});ground.plugin={type:'ground'};Composite.add(engine.world,ground);
    levels[level].build(W*.76);
    // Fit tall puzzles inside short landscape canvases without clipping targets.
    const fit=Math.min(1,Math.max(.3,(floor()-12)/310));
    if(fit<1)for(const body of Composite.allBodies(engine.world)){
      if(body.plugin.type==='ground')continue;
      Body.scale(body,fit,fit);Body.setPosition(body,{x:W*.76+(body.position.x-W*.76)*fit,y:floor()+(body.position.y-floor())*fit});
      if(body.plugin.w){body.plugin.w*=fit;body.plugin.h*=fit;}if(body.plugin.r)body.plugin.r*=fit;
      if(body.plugin.type==='bug')body.plugin.radius=22*fit;
    }
    anchor.y=Math.max(45,floor()-145*Math.min(1,fit));
    levelSelect.value=String(level);
    // Let the stack settle before a shot, without scoring its setup collisions.
    launched=false;for(let i=0;i<90;i++)Engine.update(engine,1000/60);
    bugs.forEach(b=>{b.plugin.home={...b.position};});newHead();updateHud();
    status.textContent=levels[level].hint;draw();
  }
  function updateHud() {
    scoreLabel.textContent=String(score);scoreLabel.setAttribute('aria-label','Score '+score);
    shotsLabel.textContent=shots+' '+(shots===1?'head':'heads')+' left';
    canvas.dataset.shots=String(shots);canvas.dataset.targets=String(bugs.length);canvas.dataset.score=String(score);canvas.dataset.level=String(level+1);
    canvas.dataset.levelCount=String(levels.length);canvas.dataset.levelName=levels[level].name;
    canvas.dataset.launched=String(launched);canvas.dataset.won=String(won);
  }
  function pop(body) {
    if(!bugs.includes(body))return;
    bugs=bugs.filter(b=>b!==body);Composite.remove(engine.world,body);score+=100;
    if(!reduced.matches)for(let i=0;i<18;i++)particles.push({x:body.position.x,y:body.position.y,vx:(Math.random()-.5)*9,vy:-Math.random()*7,life:1,color:i%2?'#e85d3c':'#fff0a1'});
    updateHud();
    if (!reduced.matches) particles.push({x:body.position.x,y:body.position.y-20,vx:0,vy:-4,life:1,points:true});
    if(!bugs.length) {
      const stars=awardStars();
      const rating=['Okay!','Good!','Excellent!'][stars-1];
      const finalLevel=level===levels.length-1;
      won=true;fireButton.disabled=true;fireButton.hidden=true;
      nextButtons.forEach(button=>{
        button.textContent=finalLevel?'Play again':'Next level';
        button.hidden=false;
      });
      banner.querySelector('strong').textContent=rating;
      banner.querySelector('span').textContent=score+' points · All bugs squashed.';
      banner.hidden=false;
      status.textContent=rating+' '+stars+' of 3 stars. '+score+' points.'+(finalLevel?' Final level cleared.':'');
      updateHud();
    } else status.textContent='Bug squashed! '+bugs.length+' to go.';
  }
  Events.on(engine,'collisionStart',event=>{
    if(shots===4)return;
    const impacts=new Set();
    for(const pair of event.pairs){const a=pair.bodyA,b=pair.bodyB;const speed=Vector.magnitude(Vector.sub(a.velocity,b.velocity));
      if(speed>2.1){if(a.plugin.type==='bug')pop(a);if(b.plugin.type==='bug')pop(b);}
      if(speed>2.8)for(const body of [a,b])if(['glass','tnt'].includes(body.plugin.type))impacts.add(body);
    }
    for(const body of impacts)breakBody(body);
  });
  function breakBody(body) {
    if(body.plugin.broken)return;body.plugin.broken=true;Composite.remove(engine.world,body);
    const explosive=body.plugin.type==='tnt',origin={...body.position};
    if(!reduced.matches)for(let i=0;i<(explosive?28:12);i++)particles.push({x:origin.x,y:origin.y,vx:(Math.random()-.5)*(explosive?18:8),vy:-Math.random()*9,life:1,color:explosive?'#ffb144':'#c9f9ff'});
    if(!explosive)return;
    for(const other of [...Composite.allBodies(engine.world)]){
      if(other.isStatic||other.plugin.type==='head')continue;
      const dx=other.position.x-origin.x,dy=other.position.y-origin.y,d=Math.hypot(dx,dy);
      if(d>175)continue;
      if(other.plugin.type==='bug'&&d<145){pop(other);continue;}
      if(other.plugin.type==='tnt'){breakBody(other);continue;}
      const kick=14*(1-d/190),length=Math.max(d,1);
      Body.setVelocity(other,{x:other.velocity.x+dx/length*kick,y:other.velocity.y+dy/length*kick-4});
    }
  }
  function fire(velocity) {
    if(!active||launched||shots<1||won||!head)return;
    recoil = { x: head.position.x - anchor.x, y: head.position.y - anchor.y + 12 };
    shots--;launched=true;shotTime=0;settledTime=0;drag=null;
    // Restore a dynamic, awake projectile before applying the launch velocity.
    Body.setStatic(head,false);Sleeping.set(head,false);Body.setVelocity(head,velocity);Body.setAngularVelocity(head,launchSpin);
    fireButton.disabled=true;status.textContent='Incoming Nathan!';updateHud();animate();
  }
  const readouts = app.querySelectorAll('.aim-value');
  function refreshAim() {
    readouts[0].textContent = angleInput.value + '°';
    readouts[1].textContent = powerInput.value + '%';
  }
  for (const input of [angleInput, powerInput]) input.addEventListener('input', refreshAim);
  function velocityForAim() {
    if (drag?.armed) return { x: (anchor.x-head.position.x)*.19, y: (anchor.y-head.position.y)*.19 };
    const angle = Number(angleInput.value) * Math.PI / 180;
    const speed = Number(powerInput.value) * .22;
    return { x: Math.cos(angle)*speed, y: -Math.sin(angle)*speed };
  }
  function aimFire() {
    if (!drag) fire(velocityForAim());
  }
  // Follow Matter's fixed-step gravity and air friction until first contact.
  function drawAim(bodies) {
    let { x, y } = head.position;
    const v = velocityForAim();
    let angle = 0, spin = launchSpin;
    const gravity = engine.gravity.y * engine.gravity.scale * (1000/60)**2;
    for (let i = 1; i <= 130; i++) {
      v.x *= 1-head.frictionAir;
      v.y = v.y * (1-head.frictionAir) + gravity;
      x += v.x; y += v.y;
      spin *= 1-head.frictionAir;
      angle += spin;
      if (x < 0 || x > W) break;
      let hit = false, positioned = false;
      for (const body of bodies) {
        if (body === head) continue;
        const { min, max } = body.bounds;
        if (x + reach < min.x || x - reach > max.x ||
            y + reach < min.y || y - reach > max.y) continue;
        // Only transform the preview when something is within reach.
        if (!positioned) {
          Body.setPosition(preview,{x,y});
          Body.setAngle(preview,angle);
          positioned = true;
        }
        if (Collision.collides(preview,body)) {
          hit = true;
          break;
        }
      }
      if (i % 3 === 0 || hit) {
        circle(x,y,hit ? 7 : 4.5,'#18394699');
        circle(x,y,hit ? 5 : 2.8,hit ? '#ffdb54' : '#fff');
      }
      if (hit) break;
    }
  }
  function finishShot() {
    if(won)return;
    if(shots>0){newHead();status.textContent='Give it another go. Pull back and release.';}
    else {fireButton.disabled=true;banner.hidden=false;banner.querySelector('strong').textContent='Out of Nathans';banner.querySelector('span').textContent=bugs.length+' '+(bugs.length===1?'bug remains.':'bugs remain.');status.textContent='Still buggy. Tap Retry for another go.';}
    updateHud();
  }
  function step(dt) {
    playingTime+=dt;Engine.update(engine,dt);
    if(launched){shotTime+=dt;if(shotTime>500&&head.speed<.7)settledTime+=dt;else settledTime=0;
      if(trail.length<60&&shotTime%90<dt)trail.push({...head.position});
      for(const b of [...bugs])if(b.position.y>H+60||Math.hypot(b.position.x-b.plugin.home.x,b.position.y-b.plugin.home.y)>90)pop(b);
      if(!won&&(shotTime>4800||settledTime>1000||head.position.x>W+160||head.position.y>H+160)){launched=false;finishShot();}
    }
    particles=particles.filter(p=>p.life>0);for(const p of particles){p.x+=p.vx*dt/16.67;p.y+=p.vy*dt/16.67;if(!p.points)p.vy+=.18;p.life-=dt/700;}
  }
  function circle(x,y,r,color) {ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
  function drawHead(body) {
    ctx.save();ctx.translate(body.position.x,body.position.y);ctx.rotate(body.angle);
    if(portrait.width){
      const height=headHeight,width=height*portrait.width/portrait.height;
      ctx.drawImage(portrait,-width/2-centre.x,-height/2-centre.y,width,height);
    } else {ctx.fillStyle='#553521';ctx.font='bold 21px Arial';ctx.textAlign='center';ctx.fillText('N',0,7);}
    ctx.restore();
  }
  function drawBody(b) {
    if(b.plugin.type==='head'){drawHead(b);return;}if(b.plugin.type==='ground')return;
    ctx.save();ctx.translate(b.position.x,b.position.y);ctx.rotate(b.angle);
    if(b.plugin.type==='boulder') {
      circle(0,0,b.plugin.r,'#74828a');ctx.strokeStyle='#43525c';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,b.plugin.r-2,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(-12,-12);ctx.lineTo(2,-18);ctx.lineTo(15,-5);ctx.moveTo(-9,13);ctx.lineTo(5,7);ctx.stroke();
    }else if(b.plugin.type==='bug') {
      const size=(b.plugin.radius||22)/22;ctx.scale(size,size);
      ctx.strokeStyle='#2f5122';ctx.lineWidth=3;for(const side of[-1,1])for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(side*15,i*9);ctx.lineTo(side*27,i*12);ctx.stroke();}
      circle(0,0,22,'#6b9d35');circle(-6,-6,8,'#fff8c8');circle(7,-6,8,'#fff8c8');circle(-4,-5,3,'#333');circle(6,-5,3,'#333');ctx.strokeStyle='#283d1c';ctx.beginPath();ctx.arc(0,6,8,0,Math.PI);ctx.stroke();
    }else{
      const {w,h,type}=b.plugin;ctx.fillStyle=({server:'#556b7d',glass:'#a0e7f4aa',stone:'#89939c',tnt:'#c95039'})[type]||'#c8924c';ctx.strokeStyle=({server:'#253b4b',glass:'#4d9cac',stone:'#46525e',tnt:'#7e3027'})[type]||'#7d512c';ctx.lineWidth=3;ctx.fillRect(-w/2,-h/2,w,h);ctx.strokeRect(-w/2,-h/2,w,h);
      if(type==='server'){ctx.fillStyle='#293946';for(let y=-h/2+8;y<h/2-4;y+=13){ctx.fillRect(-w/2+5,y,w-10,8);circle(w/2-10,y+4,2,'#a8d94d');}}
      else if(type==='tnt'){ctx.fillStyle='#fff0b6';ctx.fillRect(-w/2+3,-9,w-6,18);ctx.fillStyle='#8a3025';ctx.font='bold 13px Arial';ctx.textAlign='center';ctx.fillText('TNT',0,5);}
      else if(type==='glass'){ctx.strokeStyle='#ffffffba';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-w/2+4,h/2-4);ctx.lineTo(w/2-4,-h/2+4);ctx.stroke();}
      else if(type==='stone'){ctx.strokeStyle='#bfc8cd';ctx.beginPath();ctx.moveTo(-w/2+5,-h/2+5);ctx.lineTo(w/2-5,-h/2+5);ctx.stroke();}
      else {ctx.strokeStyle='#fff3';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-w/2+4,-h/2+4);ctx.lineTo(w/2-4,h/2-4);ctx.stroke();}
    }ctx.restore();
  }
  // Paint the skyline once per level and viewport.
  const backdrop = document.createElement('canvas');
  backdrop.className = 'angry-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  canvas.before(backdrop);
  let skylineDirty = true;
  function buildSkyline() {
    const layer = backdrop;
    layer.width = canvas.width; layer.height = canvas.height;
    const g = layer.getContext('2d');
    g.scale(layer.width/W, layer.height/H);
    const sky = g.createLinearGradient(0,0,0,H);
    sky.addColorStop(0, levels[level].sky[0]);
    sky.addColorStop(.78, levels[level].sky[1]);
    sky.addColorStop(1, '#f8bc89');
    g.fillStyle=sky; g.fillRect(0,0,W,H);
    const sunX = W*(.72-level*.054), sunY = H*(.21+level*.037);
    const r = Math.min(W,H)*.073;
    for (const [factor,colour] of [[1.6,'#ffefa52e'],[1.22,'#fff3b542'],[1,'#fff4bd']]) {
      g.fillStyle=colour; g.beginPath(); g.arc(sunX,sunY,r*factor,0,Math.PI*2); g.fill();
    }
    for (const [cx,cy,size] of [[.14,.16,.9],[.83,.29,.7],[.36,.39,.5],[.92,.09,.45]]) {
      g.save(); g.translate(W*cx,H*cy); g.scale(size,size);
      g.fillStyle='#ffffffe0'; g.beginPath(); g.moveTo(-102,0);
      g.bezierCurveTo(-90,-14,-79,-8,-61,-12);
      g.bezierCurveTo(-60,-36,-42,-45,-21,-39);
      g.bezierCurveTo(-4,-87,65,-54,53,-22);
      g.bezierCurveTo(72,-31,76,-12,85,-9);
      g.lineTo(112,0); g.fill(); g.restore();
    }
    const base = floor() - Math.min(98,H*.105);
    const unit = Math.min(1,H/760);
    // Stepped towers, a spire and the river crossing.
    g.save(); g.translate(0,base); g.scale(W/600,unit);
    g.globalAlpha=.49;
    for(let i=0;i<21;i++) {
      const x=i*30-10, h=55+(i*73)%89;
      g.fillStyle='#88a4ab';g.fillRect(x,-h,32,h);
    }
    for (const [x,w,h] of [[0,65,92],[52,49,166],[95,44,110],[144,66,79],[205,36,203],[241,40,161],[282,47,251],[330,58,91],[390,33,135],[422,74,76],[502,40,182],[550,57,103]]) {
      g.fillStyle='#597b93'; g.fillRect(x,-h,w,h);
      g.fillRect(x+5,-h-10,w-11,12);
      if (x===282) {
        g.beginPath();g.moveTo(x+5,-h);g.lineTo(x+w-8,-h-43);g.lineTo(x+w-8,-h);g.fill();
        g.fillRect(x+w-10,-h-68,2,50);
      }
      g.fillStyle='#38576e'; g.fillRect(x,-h,w*.26,h);
      g.fillStyle='#ffecb5';
      for(let row=1;row<h/13;row++)for(let col=1;col<w/10-1;col++)
        if ((row*11+col*3+x)%7<3)g.fillRect(x+col*10,-h+row*13,5,6);
    }
    g.globalAlpha=1;g.fillStyle='#79aab2';g.fillRect(0,0,600,110);
    g.fillStyle='#b1d3cc';for(let i=0;i<35;i++)g.fillRect(i*73%600,i*13%64,18,2);
    g.fillStyle='#476072';
    for(let x=-10;x<600;x+=100){
      g.beginPath();g.moveTo(x,-14);g.lineTo(x,44);g.lineTo(x+7,44);
      g.bezierCurveTo(x+7,-22,x+93,-22,x+93,44);
      g.lineTo(x+100,44);g.lineTo(x+100,-14);g.fill();
    }
    g.restore();
    if (H>500) {
      g.fillStyle='#465267';
      for(let i=0;i<10;i++){
        g.save(); g.translate(W*(.18+i*.052),H*(.31+.06*Math.sin(i*.67)+.016*(i%3)));
        g.rotate(.4*Math.sin(i));g.scale(.55+(i%4)*.16,.7);
        g.beginPath();g.moveTo(-14,-5);g.quadraticCurveTo(-4,-7,0,-1);g.quadraticCurveTo(5,-8,14,-5);
        g.quadraticCurveTo(6,-4,0,5);g.quadraticCurveTo(-7,-4,-14,-5);g.fill();g.restore();
      }
    }
    g.fillStyle='#518453';g.beginPath();g.moveTo(0,H);
    for(let i=0;i<=W;i+=5)g.lineTo(i,floor()-45*unit+16*unit*Math.sin(i/55)+4*Math.cos(i/8));
    g.lineTo(W,H);g.fill();
    g.fillStyle='#6f472d';g.fillRect(0,floor(),W,50);
    g.fillStyle='#9ac850';g.fillRect(0,floor(),W,9);
    for(let i=0;i<W;i+=19){
      g.fillStyle='#497c35';g.fillRect(i,floor()+9,19,4+i%7);
      g.fillStyle='#a77145';g.fillRect(i,floor()+21+i%20,9,5);
    }
    skylineDirty = false;
  }
  let recoil = { x: 0, y: 0 };
  function drawBand() {
    const loaded = head && !launched && !won && shots > 0;
    const y = anchor.y - 12;
    // Damped recoil returns the leather pouch between the fork tips.
    const bounce = !reduced.matches && launched && shotTime < 350
      ? Math.exp(-shotTime / 80) * Math.cos(shotTime / 27) : 0;
    const px = loaded ? head.position.x : anchor.x + recoil.x * bounce;
    const py = loaded ? head.position.y : y + 8 + (recoil.y - 8) * bounce;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(anchor.x - 37, y);
    ctx.lineTo(px, py);
    ctx.lineTo(anchor.x + 37, y);
    ctx.strokeStyle = '#381e19'; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = '#cc7543'; ctx.lineWidth = 3; ctx.stroke();
    for (const side of [-1, 1]) {
      const x = anchor.x + side * 37;
      ctx.fillStyle = '#52281c'; ctx.fillRect(x - 10, y - 4, 20, 13);
      ctx.fillStyle = '#ffbd5a'; ctx.fillRect(x - 9, y - 1, 18, 3);
      ctx.fillRect(x - 9, y + 4, 18, 2);
    }
    ctx.fillStyle = '#45231d'; ctx.fillRect(px - 11, py - 6, 22, 12);
    ctx.fillStyle = '#965237'; ctx.fillRect(px - 8, py - 4, 16, 6);
    ctx.restore();
  }

  function draw() {
    if(!viewW||!viewH)return;
    const dpr=Math.min(devicePixelRatio||1,2);ctx.setTransform(dpr*scale,0,0,dpr*scale,0,0);
    if (skylineDirty) buildSkyline();
    ctx.clearRect(0,0,W,H);
    for (const [width, ink] of [[20,'#482c24'],[13,'#ab5f2f'],[4,'#e4954b']]) {
      ctx.strokeStyle=ink; ctx.lineWidth=width; ctx.lineCap='round'; ctx.beginPath();
      ctx.moveTo(anchor.x, floor()-4);ctx.lineTo(anchor.x,anchor.y+35);
      for (const side of [-1,1]) {
        ctx.moveTo(anchor.x,anchor.y+35);
        ctx.quadraticCurveTo(anchor.x+side*32,anchor.y+25,anchor.x+side*37,anchor.y-12);
      }
      ctx.stroke();
      // Draw both tips explicitly: some mobile canvases clip the first curve's end cap.
      ctx.fillStyle=ink;
      for (const side of [-1,1]) {
        ctx.beginPath();
        ctx.arc(anchor.x+side*37,anchor.y-15,width/2,0,Math.PI*2);
        ctx.fill();
      }
    }
    drawBand();
    ctx.fillStyle='#fff8';for(const p of trail){ctx.beginPath();ctx.arc(p.x,p.y,2.5,0,Math.PI*2);ctx.fill();}
    const bodies = Composite.allBodies(engine.world);
    if (head && !launched && !won && shots > 0) drawAim(bodies);
    for (const b of bodies) drawBody(b);
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0,p.life);
      if (p.points) {
        ctx.font='bold 24px Arial'; ctx.textAlign='center';
        ctx.strokeStyle='#61351d'; ctx.lineWidth=4; ctx.strokeText('+100',p.x,p.y);
        ctx.fillStyle='#fff49b'; ctx.fillText('+100',p.x,p.y);
      } else circle(p.x,p.y,4,p.color);
    }
    ctx.globalAlpha=1;
    if (head) {
      const x = String(canvasLeft + head.position.x * scale);
      const y = String(canvasTop + head.position.y * scale);
      if (canvas.dataset.headX !== x) canvas.dataset.headX = x;
      if (canvas.dataset.headY !== y) canvas.dataset.headY = y;
    }
  }
  function tick(now) {
    frame=0;if(!active||document.hidden)return;
    const delta=lastTime?Math.min(now-lastTime,50):0;lastTime=now;accumulator+=delta;
    while(accumulator>=1000/60){step(1000/60);accumulator-=1000/60;}
    draw();frame=requestAnimationFrame(tick);
  }
  function animate(){if(active&&!document.hidden&&!frame){lastTime=0;frame=requestAnimationFrame(tick);}}
  let canvasLeft = 0, canvasTop = 0;
  function resize() {
    if(!active)return;
    const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
    canvasLeft = rect.left; canvasTop = rect.top;
    skylineDirty = true;
    viewW=rect.width;viewH=rect.height;const nextW=innerWidth<innerHeight?600:1000,nextH=rect.height/rect.width*nextW;
    const orientationChanged=nextW!==W,shiftY=nextH-H;W=nextW;H=nextH;scale=viewW/W;
    const dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(viewW*dpr);canvas.height=Math.round(viewH*dpr);
    if(orientationChanged||!head)reset();
    else {
      // Browser bars change the available height. Move the scene with its floor,
      // preserving the shot, score and physics instead of restarting the level.
      if(Math.abs(shiftY)>.001){
        anchor.y+=shiftY;
        for(const body of Composite.allBodies(engine.world)){
          Body.translate(body,{x:0,y:shiftY});
          if(body.plugin.home)body.plugin.home.y+=shiftY;
        }
        for(const point of [...trail,...particles])point.y+=shiftY;
      }
      draw();
    }
    animate();
  }
  function point(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.x)/scale,y:(e.clientY-r.y)/scale};}
  // Measure travel from the grab point in CSS pixels, independent of game scale.
  canvas.addEventListener('pointerdown', e => {
    if (!active || drag || e.button !== 0 || launched || won || shots < 1 || !head) return;
    const p = point(e);
    if (Math.hypot(p.x - head.position.x, p.y - head.position.y) > 75) return;
    const touch = e.pointerType === 'touch';
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0,
      threshold: touch ? 10 : 7, jitter: touch ? 5 : 3, armed: false, message: status.textContent };
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    const distance = Math.hypot(dx, dy);
    // A deliberate pull arms the shot. Keep the last visible aim through lift-off
    // noise, but allow a deliberate return to the starting point to disarm it.
    if (distance < drag.threshold && (!drag.armed || distance > 3)) return;
    // A lone small move can be finger roll. Two steps in the same direction
    // are fine aiming, so don't make a slow drag jump in five-pixel chunks.
    const stepX = dx - drag.dx, stepY = dy - drag.dy;
    if (distance > 3 && Math.hypot(stepX, stepY) <= drag.jitter) {
      const last = drag.pending;
      if (!last || e.timeStamp - last.time > 100 ||
          last.x * (stepX - last.x) + last.y * (stepY - last.y) <= 0) {
        drag.pending = { x: stepX, y: stepY, time: e.timeStamp };
        return;
      }
    }
    drag.pending = null;
    if (distance <= 3) {
      drag.armed = false;
      drag.dx = drag.dy = 0;
      Body.setPosition(head, anchor);
      status.textContent = drag.message;
    } else {
      if (!drag.armed) status.textContent = 'Release the Nathan.';
      drag.armed = true;
      drag.dx = dx;
      drag.dy = dy;
      const ratio = Math.min(1 / scale, 110 / distance);
      Body.setPosition(head, { x: anchor.x + dx * ratio, y: anchor.y + dy * ratio });
    }
    // tick() draws once per display frame. Keep the input current even if a
    // release arrives before the next frame, without repainting for each event.
  });
  function cancelDrag(e = {}) {
    if (!drag || (e.pointerId != null && drag.id !== e.pointerId)) return;
    status.textContent = drag.message;
    drag = null;
    if (head && !launched) Body.setPosition(head, anchor);
    draw();
  }
  canvas.addEventListener('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.armed) return cancelDrag(e);
    // Launch the previewed shot, never the possibly noisy pointerup coordinates.
    fire(velocityForAim());
  });
  canvas.addEventListener('pointercancel', cancelDrag);
  canvas.addEventListener('lostpointercapture', cancelDrag);
  window.addEventListener('blur', cancelDrag);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('keydown',e=>{
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)){e.preventDefault();
      if(e.key===' ')aimFire();else if(e.key==='ArrowUp'||e.key==='ArrowDown')angleInput.value=String(clamp(Number(angleInput.value)+(e.key==='ArrowUp'?5:-5),5,70));
      else powerInput.value=String(clamp(Number(powerInput.value)+(e.key==='ArrowRight'?5:-5),30,100));
      refreshAim();}
  });
  fireButton.addEventListener('click',aimFire);app.querySelector('.angry-reset').addEventListener('click',reset);
  function advanceLevel() {
    if(!won)return;
    level=(level+1)%levels.length;
    reset();
    canvas.focus({preventScroll:true});
  }
  nextButtons.forEach(button=>button.addEventListener('click',advanceLevel));
  levelSelect.addEventListener('change',()=>{level=clamp(Number(levelSelect.value)||0,0,levels.length-1);reset();});
  function sync(){const next=['ios','android'].includes(document.documentElement.dataset.theme)&&document.body.dataset.view==='angry'&&!document.getElementById('home-window').hidden;
    active=next;if(!active){if(frame)cancelAnimationFrame(frame);frame=0;lastTime=0;accumulator=0;cancelDrag();return;}resize();animate();}
  document.addEventListener('nathan:viewchange',sync);document.addEventListener('nathan:themechange',sync);document.addEventListener('nathan:windowopen',sync);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(frame)cancelAnimationFrame(frame);frame=0;lastTime=0;accumulator=0;cancelDrag();}else sync();});
  window.addEventListener('resize',resize,{passive:true});sync();
})();
