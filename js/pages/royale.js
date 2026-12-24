// GSKY Royale — координаты арены 400 × 500, время в секундах.
(() => {
    const cards = [
        ['Воин','bronze','Бронза',3,'Ближний бой, защищает лучников',480,40,9,83,0.95],
        ['Лучники','silver','Серебро',3,'Два стрелка дальнего боя',145,35,102,36,1.05],
        ['Пушка','gold','Золото',4,'Оборона на 30 секунд',630,0,126,98,1.15],
        ['Гигант','legendary','Легенда',5,'Атакует только постройки',1150,23,10,140,1.6]
    ];
    const sides = ['#45eaff','#ff657e'];
    const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
    const clamp = (x,a,b) => Math.max(a,Math.min(x,b));
    const lane = x => x<200 ? 99 : 301;
    let units, shots, sparks, energy, cooldown, time, think, selected, state, pointer, frame, last;
    const dialog = document.createElement('dialog');
    dialog.id = 'sky-royale';
    dialog.setAttribute('aria-label','GSKY Royale');
    dialog.innerHTML = `
      <header><strong>GSKY <b>ROYALE</b></strong><output></output>
        <button data-pause aria-label="Пауза">Ⅱ</button><button data-close aria-label="Выйти">×</button></header>
      <section><canvas width="800" height="1000" aria-label="Арена. Ваша территория внизу"></canvas>
        <article><div></div></article></section>
      <div class="sky-controls">
        <div class="sky-status"><b></b><meter min="0" max="10"></meter><span></span></div>
        <div class="sky-hand">${cards.map(([name,tier,label,cost],i)=>`
          <button style="--rim:var(--tier-${tier})" title="${cards[i][4]}">
          <i>${cost}</i><canvas width="160" height="104"></canvas>${name}<small>${label}</small></button>`).join('')}</div>
      </div>`;
    document.body.append(dialog);
    const get = s => dialog.querySelector(s);
    const board = get('canvas'), ctx = board.getContext('2d');
    ctx.scale(2,2);
    const buttons = [...dialog.querySelectorAll('.sky-controls button')];
    const panel = get('article');

    function spawn(side,type,x,y) {
        const core = type===5, tower = type>=4;
        const [, , , , ,hp,speed,range,damage,delay] = cards[type] ||
            [,,,,,core?2600:1550,0,core?117:124,core?76:55,0.95];
        units.push({side,type,x,y,hp,max:hp,speed,range,damage,delay,
            radius:[10,8,15,16,19,24][type],tower,building:!speed,cd:0.35,
            target:null,flash:0,walk:0,life:30});
    }
    function reset() {
        hintUntil=0; units=[]; shots=[]; sparks=[]; energy=[6,6]; cooldown=[[],[]];
        time=180; think=1.5; selected=0; pointer=null;
        for(let side=0;side<2;side++){
            spawn(side,5,200,side?64:436);
            for(const x of [99,301]) spawn(side,4,x,side?118:382);
        }
    }
    function valid(side,type,x,y) {
        const depth=side?500-y:y;
        return x>=24 && x<=376 && depth>=283 && depth<=478 &&
            !units.some(u=>u.building && distance(u,{x,y})<u.radius+(type===1?22:16));
    }
    function play(side,type,x,y) {
        const cost=cards[type][3];
        if(energy[side]<cost || cooldown[side][type]>0 || !valid(side,type,x,y)) return false;
        energy[side]-=cost;
        cooldown[side][type]=3;
        if(type===1) {
            spawn(side,type,x-11,y);
            spawn(side,type,x+11,y);
        } else spawn(side,type,x,y);
        sparks.push({x,y,t:0.36,color:sides[side]});
        return true;
    }
    function bot() {
        const danger=units.filter(u=>!u.side && u.y<320 && !u.building).sort((a,b)=>a.y-b.y)[0];
        const weak=units.filter(u=>!u.side && u.type===4).sort((a,b)=>a.hp-b.hp)[0];
        const x=danger?.x ?? (weak && weak.hp<weak.max ? weak.x : Math.random()<0.5?99:301);
        const plan=danger ? (danger.type===3?[2,1,0]:[0,1,2]) :
            units.some(u=>u.side && u.type===3) ? [1,0] : Math.random()<0.6?[3,0,1]:[0,1,3];
        for(const type of plan){
            const y=type===2?176:danger?202:type===3?72:164;
            if(play(1,type,clamp(x+Math.random()*56-28,30,370),y)) return;
        }
    }
    // При переходе через разлом отряд сначала выходит на ближайший мост.
    function waypoint(u,v) {
        const top=u.y<250, bridge=lane(u.x);
        if(Math.abs(u.y-250)<22) return {x:bridge,y:v.y<250?226:274};
        if(top!==(v.y<250) && Math.abs(v.y-250)>=22) {
            if(Math.abs(u.x-bridge)>10) return {x:bridge,y:top?225:275};
            return {x:bridge,y:top?275:225};
        }
        return v;
    }
    const gap=(u,v)=>distance(u,v)-v.radius-u.radius;
    function act(u,dt) {
        u.cd-=dt; u.flash-=dt;
        if(u.type===2) {u.life-=dt; u.hp=Math.min(u.hp,u.max*u.life/30);}
        if(u.hp<=0) return;
        let v=u.target;
        if(!v || v.hp<=0 || gap(u,v)>u.range) {
            v=null;
            let best=Infinity;
            for(const other of units){
                if(other.side===u.side || other.hp<=0 || (u.type===3&&!other.building)) continue;
                const d=gap(u,other);
                if(d> (u.speed?115:u.range) && (!other.tower || !u.speed)) continue;
                if(d<best){best=d;v=other;}
            }
            u.target=v;
        }
        if(!v) return;
        if(gap(u,v)<=u.range && (u.range>20 || Math.abs(u.y-250)>22 || Math.abs(v.y-250)<22 || (u.y-250)*(v.y-250)>0)){
            if(u.cd<=0){
                shots.push({x:u.x,y:u.y,v,damage:u.damage,color:sides[u.side],speed:u.range>20?330:650});
                u.cd=u.delay;
            }
        } else if(u.speed){
            const goal=waypoint(u,v);
            const k=Math.min(1,u.speed*dt/Math.max(0.01,distance(u,goal)));
            u.x+=(goal.x-u.x)*k; u.y+=(goal.y-u.y)*k; u.walk+=dt*10;
        }
    }
    function step(dt) {
        time=Math.max(0,time-dt);
        for(let s=0;s<2;s++){
            energy[s]=Math.min(10,energy[s]+dt/(time<=60?1.25:2.5));
            cooldown[s]=cooldown[s].map(t=>Math.max(0,t-dt));
        }
        think-=dt;
        if(think<=0){bot();think=1+Math.random()*1.7;}
        for(const u of units) act(u,dt);
        for(const u of units) if(u.speed){
            for(const v of units){
                if(u===v || gap(u,v)>=0) continue;
                const k=-gap(u,v)*(v.speed?0.48:1)/Math.max(0.1,distance(u,v));
                u.x+=(u.x-v.x)*k; u.y+=(u.y-v.y)*k;
            }
            u.x=clamp(u.x,15,385);u.y=clamp(u.y,15,485);
            if(Math.abs(u.y-250)<22) u.x=clamp(u.x,lane(u.x)-18,lane(u.x)+18);
        }
        shots=shots.filter(p=>{
            if(p.v.hp<=0) return false;
            const k=p.speed*dt/Math.max(0.1,distance(p,p.v));
            if(k>=1){
                p.v.hp-=p.damage;p.v.flash=0.11;
                sparks.push({x:p.v.x,y:p.v.y,color:p.color,t:0.22});
                return false;
            }
            p.x+=(p.v.x-p.x)*k;p.y+=(p.v.y-p.y)*k;
            return true;
        });
        sparks=sparks.filter(p=>(p.t-=dt)>0);
        units=units.filter(u=>u.hp>0);
        const towers=[0,1].map(s=>units.filter(u=>u.tower&&u.side===s));
        const alive=towers.map(ts=>ts.some(u=>u.type===5));
        if(!time || !alive[0] || !alive[1]){
            const score=towers.map((ts,i)=>alive[i]?ts.length*10000+Math.ceil(ts.reduce((n,t)=>n+t.hp,0)):0);
            show('end',score[0]===score[1]?'Ничья':score[0]>score[1]?'Победа!':'Поражение');
        }
    }

    // Рисунок карточки и боевая фигурка используют один силуэт.
    function poly(c,fill,...points){
        c.fillStyle=fill;c.beginPath();
        for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
        c.closePath();c.fill();
    }
    function disk(c,x,y,r,color){
        c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    function sprite(c,type,color,x,y,scale,flip=false){
        c.save();c.translate(x,y);c.scale(flip?-scale:scale,scale);
        const ink='#0b1026', steel='#7788b1', light='#e0edff', gold='#ffc35a';
        c.lineWidth=2;
        if(type>=4){
            const crown=type===5;
            poly(c,ink,-19,14,-15,-9,15,-9,19,14,0,21);
            poly(c,steel,-16,11,-12,-8,12,-8,16,11,0,17);
            poly(c,'#374168',0,-8,12,-8,16,11,0,17);
            poly(c,color,-19,-15,19,-15,14,-4,0,1,-14,-4);
            poly(c,light,-19,-15,0,-10,19,-15,0,-20);
            poly(c,ink,-5,13,-4,5,0,2,4,5,5,13);
            if(crown) poly(c,gold,-13,-12,-16,-25,-6,-19,0,-30,6,-19,16,-25,13,-12);
            disk(c,0,-10,5,ink);disk(c,0,-10,3,color);
        } else if(type===2){
            poly(c,steel,-16,11,-12,-4,12,-4,16,11);
            disk(c,0,0,13,ink);disk(c,0,0,10,color);
            poly(c,light,-6,0,-8,-18,8,-18,6,0);
            poly(c,steel,0,0,0,-18,8,-18,6,0);
            disk(c,0,-17,8,ink);disk(c,0,-17,5,color);
            disk(c,-12,9,6,ink);disk(c,12,9,6,ink);
        } else {
            const giant=type===3, bow=type===1;
            poly(c,ink,-14,15,-10,-3,10,-3,14,15);
            poly(c,color,-12,11,-9,-3,9,-3,12,11,0,15);
            poly(c,'#253154',-7,1,7,1,0,12);
            if(bow){
                poly(c,color,-14,3,-10,-12,0,-21,10,-12,14,3);
                c.strokeStyle=gold;c.beginPath();c.arc(5,0,13,-1.4,1.4);c.stroke();
                poly(c,light,9,13,8,-14,11,-19,12,-13);
            } else if(giant){
                for(const dx of [-13,13]){
                    disk(c,dx,5,8,ink);disk(c,dx,4,7,gold);
                    disk(c,dx,3,4,'#a95936');
                }
                poly(c,gold,-10,-5,-16,-17,-6,-12,6,-12,16,-17,10,-5);
            } else {
                poly(c,light,10,7,11,-14,16,-20,16,7);
                poly(c,gold,7,3,19,3,19,6,7,6);
                poly(c,color,-4,-12,-1,-21,6,-23,10,-19,3,-18,3,-11);
                disk(c,-11,6,9,ink);disk(c,-11,6,7,steel);disk(c,-11,6,4,color);
            }
            disk(c,0,-6,10,bow?ink:giant?gold:light);
            poly(c,ink,-9,-8,9,-8,6,0,0,3,-6,0);
            poly(c,color,-6,-6,-1,-5,-1,-3,-5,-3, -6,-6);
            poly(c,color,6,-6,1,-5,1,-3,5,-3);
        }
        c.restore();
    }
    const field=document.createElement('canvas');
    field.width=800;field.height=1000;
    function terrain(){
        const c=field.getContext('2d');c.scale(2,2);
        const g=c.createLinearGradient(0,0,0,500);
        ['#421f45','#202141','#10122e','#132e49','#124058'].forEach((col,i)=>g.addColorStop(i/4,col));
        c.fillStyle=g;c.fillRect(0,0,400,500);
        for(let y=0;y<500;y+=25)for(let x=0;x<400;x+=25){
            c.fillStyle=(x+y)%50?'#ffffff06':'#00000009';c.fillRect(x,y,24,24);
        }
        for(const x of [99,301]){
            poly(c,'#a2bbff10',x-31,100,x,65,x+31,100,x+31,400,x,435,x-31,400);
            for(const y of [118,382]){
                disk(c,x,y,37,'#ffffff14');disk(c,x,y,35,'#171c37');
                disk(c,x,y,31,y<250?'#612d4b':'#165371');
            }
        }
        poly(c,'#080920',0,219,140,231,200,215,260,231,400,219,400,281,260,269,200,285,140,269,0,281);
        for(let i=0;i<140;i++) disk(c,(i*137)%400,232+(i*29)%36,i%3*0.52,'#cab6ff99');
        for(const x of [99,301]){
            c.fillStyle='#8495ca';c.fillRect(x-30,218,60,64);
            for(let y=218;y<282;y+=8){
                c.fillStyle='#2e365e';c.fillRect(x-26,y,52,7);
                c.fillStyle='#b9ccff';c.fillRect(x-30,y,4,5);c.fillRect(x+26,y,4,5);
            }
        }
        for(let i=0;i<15;i++){
            const h=4+Math.sin(i*1.6)**2*(16-Math.abs(i-7)*2);
            c.fillStyle='#ad92ff';c.fillRect(164+i*5,250-h,3,2*h);
        }
        for(const x of [0,400])for(let i=0;i<24;i++){
            const y=(i*67)%500,dx=x? -1:1;
            poly(c,y<250?'#a8447655':'#3aa6bd55',x,y-24,x+dx*(8+i%6*3),y,x,y+34);
        }
    }
    function draw(){
        ctx.drawImage(field,0,0,400,500);
        if(state==='battle' && selected!==null){
            ctx.fillStyle='#56eaff0b';ctx.fillRect(24,283,352,195);
            ctx.strokeStyle='#69f5ff77';ctx.setLineDash([6,6]);ctx.strokeRect(24,283,352,195);ctx.setLineDash([]);
            if(pointer){
                const {x,y}=pointer;
                disk(ctx,x,y,17,valid(0,selected,x,y)?'#62ffee77':'#ff516577');
            }
        }
        for(const u of units){
            const {x,y,type,side,radius:r}=u;
            const color=u.flash>0?'white':sides[side];
            disk(ctx,x,y+6,r,'#05091d99');
            sprite(ctx,type,color,x,y+Math.sin(u.walk)*1.3,r/17,!!side);
            const w=u.tower?56:r*2+5, top=y-r*1.65-6;
            ctx.fillStyle='#080b21';ctx.fillRect(x-w/2-1,top-1,w+2,6);
            ctx.fillStyle=color;ctx.fillRect(x-w/2,top,w*u.hp/u.max,4);
            if(u.tower){
                ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.fillStyle='white';
                ctx.fillText(Math.ceil(u.hp),x,Math.max(11,top-4));
            }
        }
        for(const p of shots){disk(ctx,p.x,p.y,4,p.color);disk(ctx,p.x,p.y,2,'white');}
        for(const p of sparks){
            ctx.strokeStyle=p.color;ctx.globalAlpha=p.t*2.5;
            ctx.beginPath();ctx.arc(p.x,p.y,25-p.t*60,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;
        }
    }

    function hud(){
        const left=Math.ceil(time);
        get('output').textContent=(left<=60?'×2  ':'')+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
        get('meter').value=energy[0];
        get('.sky-controls b').textContent='⚡ '+Math.floor(energy[0]);
        const wait=Math.ceil(cooldown[0][selected]||0);
        const info=performance.now()<hintUntil?'Выберите свободное место внизу':selected===null?'Выберите карту': wait?'Карта готова через '+wait+' с':
            energy[0]<cards[selected][3]?'Не хватает энергии':cards[selected][4];
        if(get('.sky-controls span').textContent!==info) get('.sky-controls span').textContent=info;
        buttons.forEach((b,i)=>{
            b.setAttribute('aria-pressed',String(selected===i));
            b.classList.toggle('waiting',energy[0]<cards[i][3] || cooldown[0][i]>0);
        });
    }
    function tick(now){
        if(state!=='battle')return;
        let dt=Math.min((now-last)/1000,0.25);
        last=now;
        while(dt>0 && state==='battle'){
            step(Math.min(dt,1/40));dt-=1/40;
        }
        draw();
        if(state==='battle'){
            if(now-lastHud>100){hud();lastHud=now;}
            frame=requestAnimationFrame(tick);
        }
    }
    let lastHud=0, hintUntil=0;
    function show(mode,title){
        cancelAnimationFrame(frame);
        state=mode;
        panel.hidden=mode==='battle';
        get('[data-pause]').disabled=mode!=='battle';
        hud();draw();
        if(mode==='battle'){
            last=performance.now();lastHud=0;
            frame=requestAnimationFrame(tick);
            return;
        }
        const count=s=>units.filter(u=>u.tower&&u.side===s).length;
        const desc=mode==='end'?'Осталось башен • Вы '+count(0)+' / Бот '+count(1):
            'Вы играете за голубых. Выберите карту и нажмите на своей половине арены. Сломайте главную башню или сохраните больше башен за 3 минуты. При равенстве решает их здоровье.';
        get('article div').innerHTML='<small>АРЕНА 01　 /　 ЗВЁЗДНЫЙ РАЗЛОМ</small><h2>'+title+'</h2><p>'+desc+'</p><button>'+
            (mode==='pause'?'Продолжить':mode==='end'?'Реванш':'В бой против бота')+'</button>';
        get('article button').onclick=()=>{
            if(mode==='end')reset();
            show('battle');
        };
        get('article button').focus();
    }
    function point(e){
        const r=board.getBoundingClientRect();
        return {x:(e.clientX-r.left)*400/r.width,y:(e.clientY-r.top)*500/r.height};
    }
    function place(p){
        if(state!=='battle'||selected===null)return;
        if(play(0,selected,p.x,p.y)) {selected=null;hintUntil=0;}
        else if(!valid(0,selected,p.x,p.y)) hintUntil=performance.now()+1200;
        pointer=null;
        draw();hud();
    }
    terrain();
    buttons.forEach((btn,i)=>{
        const c=btn.querySelector('canvas').getContext('2d');
        sprite(c,i,sides[0],80,60,2.4);
        btn.onclick=e=>{if(!e.detail || state!=='battle'){selected=i;hud();draw();}};
        btn.onpointerdown=e=>{
            if(state!=='battle')return;
            selected=i;hintUntil=0;btn.setPointerCapture(e.pointerId);hud();
        };
        btn.onpointermove=e=>{if(btn.hasPointerCapture(e.pointerId))pointer=point(e);};
        btn.onpointerup=e=>{
            if(btn.hasPointerCapture(e.pointerId)&&point(e).y<=500)place(point(e));
            pointer=null;
        };
        btn.onpointercancel=()=>{pointer=null;};
    });
    board.onpointermove=e=>{pointer=point(e);};
    board.onpointerleave=()=>{pointer=null;};
    board.onclick=e=>place(point(e));
    const pause=()=>{if(state==='battle')show('pause','Пауза');};
    get('[data-pause]').onclick=pause;
    get('[data-close]').onclick=()=>dialog.close();
    dialog.oncancel=e=>{if(state==='battle'){e.preventDefault();pause();}};
    dialog.onclose=()=>{state='closed';cancelAnimationFrame(frame);};
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
    window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close();});
    window.openSkyRoyale=()=>{
        if(dialog.open)return;
        reset();dialog.showModal();show('intro','GSKY Royale');
    };
})();
