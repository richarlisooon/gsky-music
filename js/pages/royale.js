// GSKY Royale — координаты арены 400 × 500, время в секундах.
(() => {
    const cards = [
        ['Воин','bronze','Бронза',3,'Ближний бой, защищает лучников',480,40,9,83,0.95],
        ['Лучники','bronze','Бронза',3,'Два стрелка дальнего боя',145,35,102,36,1.05],
        ['Пушка','bronze','Бронза',4,'Оборона на 30 секунд',630,0,126,98,1.15],
        ['Гигант','silver','Серебро',5,'Атакует только постройки',1150,23,10,140,1.6]
    ];
    const sides = ['#45eaff','#ff657e'];
    const distance = (a,b) => Math.sqrt((a.x-b.x)**2+(a.y-b.y)**2);
    const clamp = (x,a,b) => Math.max(a,Math.min(x,b));
    const lane = x => x<200 ? 99 : 301;
    let units, shots, sparks, energy, cooldown, time, think, selected, state, pointer, frame, last;
    const dialog = document.createElement('dialog');
    dialog.id = 'sky-royale';
    dialog.setAttribute('aria-label','GSKY Royale');
    dialog.innerHTML = `
      <header><strong>GSKY <b>ROYALE</b></strong><output></output>
        <button data-audio></button><button data-pause aria-label="Пауза">Ⅱ</button><button data-close aria-label="Выйти">×</button></header>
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

    // Сэмплы только для открытой игры. Ограничиваем частоту залпов и число голосов.
    let muted=false;
    try { muted=localStorage.getItem('skyRoyaleMute')==='1'; } catch {}
    const sounds={}, played={};
    function sound(name){
        if(muted || !dialog.open || state!=='battle')return;
        const now=performance.now();
        if(now-(played[name]??-1000)<(name==='boom'?470:165))return;
        const clip=sounds[name];
        if(!clip)return;
        played[name]=now;
        clip.currentTime=0;
        clip.play().catch(()=>{});
    }
    function stopSounds(){
        for(const clip of Object.values(sounds))clip.pause();
    }
    function initSounds(){
        if(muted || sounds.hit)return;
        for(const [name,volume] of Object.entries({hit:.68,shot:.16,boom:.29,deploy:.56})){
            const clip=new Audio('assets/royale/'+name+'.mp3');
            clip.volume=volume;
            sounds[name]=clip;
        }
    }
    const audioButton=get('[data-audio]');
    function audioIcon(){
        audioButton.setAttribute('aria-label',muted?'Включить звуки':'Выключить звуки');
        audioButton.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-5v16l-5-5H3z"/><path d="'+(muted?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8M19 5q7 7 0 14')+'"/></svg>';
    }
    audioButton.onclick=()=>{
        muted=!muted;
        try { localStorage.setItem('skyRoyaleMute',muted?'1':'0'); } catch {}
        if(muted)stopSounds();else {initSounds();sound('deploy');}
        audioIcon();
    };
    audioIcon();

    // Сервер назначает каждой команде такт. Показываем только подтверждённые такты.
    let duel=null, me=0, generation=0;
    const projectY=y=>me?500-y:y;
    async function request(action,fields={}){
        const user=getCurrentUser();
        if(!user)throw Error('Для дуэли войдите в аккаунт');
        const res=await fetch('../api/royale.php',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({action,user_id:user.id,...fields}),
            keepalive:action==='leave',signal:AbortSignal.timeout(6000)
        });
        if(!res.ok)throw Error('Ошибка подключения');
        const data=await res.json();
        if(!data.success)throw Object.assign(Error(data.error),{rejected:true});
        return data;
    }
    function finishDuel(leave=false){
        ++generation;
        const d=duel;
        duel=null;me=0;
        if(!d)return;
        clearTimeout(d.timer);
        if(leave && !d.done)request('leave',{id:d.id}).catch(()=>{});
    }
    function message(title,description){
        cancelAnimationFrame(frame);
        state='lobby';panel.hidden=false;get('[data-pause]').disabled=true;
        get('article div').innerHTML='<h2></h2><p></p><button>Назад</button>';
        get('article h2').textContent=title;
        get('article p').textContent=description;
        get('article button').onclick=()=>{finishDuel(true);reset();show('intro','GSKY Royale');};
    }
    async function lobby(){
        message('Дуэль','Загружаем игроков…');
        const token=++generation;
        try{
            const user=getCurrentUser();
            if(!user)throw Error('Для дуэли войдите в аккаунт');
            const users=(await apiGetUsers()).filter(u=>Number(u.id)!==Number(user.id));
            if(token!==generation)return;
            get('article p').innerHTML='<input placeholder="Найти игрока" aria-label="Найти игрока"><select aria-label="Соперник"></select><button>Пригласить</button>';
            const search=get('article input'),list=get('article select'),invite=get('article p button');
            search.oninput=()=>{
                const q=search.value.trim().toLowerCase();
                list.replaceChildren(...users.filter(u=>u.username.toLowerCase().includes(q)).map(u=>new Option(u.username,u.id)));
                invite.disabled=!list.value;
            };
            search.oninput();
            invite.onclick=async()=>{
                if(!list.value)return;
                const name=list.selectedOptions[0].text;
                message('Отправка…',name);
                try{
                    const data=await request('invite',{to:Number(list.value)});
                    if(token!==generation){request('leave',{id:data.id}).catch(()=>{});return;}
                    message('Ждём ответа',name+' • Приглашение действует 2 минуты');
                    get('article button').textContent='Отменить вызов';
                    connect(data);
                }catch(e){if(token===generation)message('Не удалось вызвать',e.message);}
            };
        }catch(e){if(token===generation)message('Дуэль',e.message);}
    }
    window.respondRoyale=async(id,accept)=>{
        if(accept && dialog.open)throw Error('Сначала завершите текущую игру');
        const data=await request(accept?'accept':'decline',{id});
        if(!accept)return;
        initSounds();dialog.showModal();loadArt();connect(data);
    };
    function connect(data){
        reset();
        const d=duel={id:data.id,moves:[],cursor:0,frame:0,latest:0,queue:[],done:false};
        me=data.side;
        receive(d,data);
        poll(d);
    }
    function receive(d,data){
        if(data.status==='pending')return;
        if(data.status!=='playing'){
            d.done=true;
            const reason={left:data.lost?'Вы вышли из боя':'Победа! Соперник вышел',declined:'Вызов отклонён',expired:'Время ожидания истекло',cancelled:'Вызов отменён'};
            message('Дуэль',reason[data.status]||'Матч завершён');
            return;
        }
        d.moves.push(...data.moves);
        d.latest=data.tick;
        d.received=performance.now();
        if(data.tick<0){
            message('Бой через '+Math.ceil(-data.tick/40),'Вы играете за голубых. В дуэли нет паузы.');
            get('article button').textContent='Выйти';
        }else if(state!=='battle'){
            show('battle');sound('deploy');
        }
    }
    async function poll(d){
        if(duel!==d || d.done || d.busy)return;
        clearTimeout(d.timer);
        d.busy=true;
        const move=d.queue.shift();
        try{
            const data=await request(move?'move':'sync',{id:d.id,since:d.moves.length,...move});
            if(duel!==d||d.done)return;
            receive(d,data);
            d.error=false;
        }catch(e){
            if(duel!==d||d.done)return;
            if(e.rejected){d.done=true;message('Дуэль',e.message);return;}
            d.error=true;
            if(state!=='battle')message('Дуэль','Восстанавливаем соединение…');
        }finally{
            d.busy=false;
            if(duel===d&&!d.done)d.timer=setTimeout(()=>poll(d),d.error?1200:d.queue.length?0:state==='battle'?280:650);
        }
    }
    function advance(d,now){
        const target=d.latest>=7200?7200:Math.min(d.latest,Math.floor(d.latest-12+(now-d.received)/25));
        while(d.frame<target && state==='battle'){
            while(d.cursor<d.moves.length && d.moves[d.cursor][0]<=d.frame){
                const [,side,type,x,y]=d.moves[d.cursor++];
                play(side,type,x,y);
            }
            step(0.025);d.frame++;
        }
    }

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
        if(side===me)sound('deploy');
        cooldown[side][type]=3;
        if(type===1) {
            spawn(side,type,x-11,y);
            spawn(side,type,x+11,y);
        } else spawn(side,type,x,y);
        sparks.push({x,y,t:0.36,duration:0.36,color:sides[side^me]});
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
        if(u.type===5 && u.hp===u.max && units.filter(v=>v.side===u.side && v.type===4 && v.hp>0).length===2)return;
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
                sound(u.type===2?'boom':u.range>20?'shot':'hit');
                shots.push({type:u.type,x:u.x,y:u.y,v,damage:u.damage,color:sides[u.side^me],speed:u.range>20?330:650});
                u.cd=u.delay;
            }
        } else if(u.speed){
            const goal=waypoint(u,v);
            const k=Math.min(1,u.speed*dt/Math.max(0.01,distance(u,goal)));
            u.x+=(goal.x-u.x)*k; u.y+=(goal.y-u.y)*k; u.walk+=dt*10;
        }
    }
    function step(dt) {
        time=duel ? (7199-duel.frame)/40 : Math.max(0,time-dt);
        for(let s=0;s<2;s++){
            energy[s]=Math.min(10,energy[s]+dt/(time<=60?1.25:2.5));
            cooldown[s]=cooldown[s].map(t=>Math.max(0,t-dt));
        }
        think-=dt;
        if(!duel && think<=0){bot();think=1+Math.random()*1.7;}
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
                sparks.push({x:p.v.x,y:p.v.y,color:p.color,t:0.22,duration:0.22});
                return false;
            }
            p.x+=(p.v.x-p.x)*k;p.y+=(p.v.y-p.y)*k;
            return true;
        });
        sparks=sparks.filter(p=>(p.t-=dt)>0);
        if(units.some(u=>u.hp<=0&&u.tower))sound('boom');
        for(const u of units)if(u.hp<=0 && u.building){
            sparks.push({x:u.x,y:u.y,t:.58,duration:.58,breaking:true,color:sides[u.side^me]});
        }
        units=units.filter(u=>u.hp>0);
        const towers=[0,1].map(s=>units.filter(u=>u.tower&&u.side===s));
        const alive=towers.map(ts=>ts.some(u=>u.type===5));
        if(!time || !alive[0] || !alive[1]){
            const score=towers.map((ts,i)=>alive[i]?ts.length*10000+Math.ceil(ts.reduce((n,t)=>n+t.hp,0)):0);
            show('end',score[0]===score[1]?'Ничья':score[me]>score[1-me]?'Победа!':'Поражение');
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
    function sprite(c,type,color,x,y,scale,flip=false,attack=0){
        c.save();c.translate(x,y);c.scale(flip?-scale:scale,scale);
        c.lineJoin='round';c.lineCap='round';
        const dark='#100e24', team=flip?'#ab174b':'#1955c2';
        function metal(...colors){
            const g=c.createLinearGradient(-14,-8,14,4);
            colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
            return g;
        }
        const steel=metal('#59628b','#ffffff','#aabade','#424972'),
            brass=metal('#b35928','#fff4a8','#ffbc48','#854328'),
            cloth=metal(color,team,'#211b4d');
        function shape(fill,d,w=1){
            const path=new Path2D(d);
            c.fillStyle=fill;c.fill(path);
            if(w){c.strokeStyle=dark;c.lineWidth=w;c.stroke(path);}
        }
        function jewel(x,y,r,fill){
            disk(c,x,y,r+0.8,dark);disk(c,x,y,r,fill);
            disk(c,x-r*.26,y-r*.35,r*.26,'#ffffffaa');
        }
        if(type>=4){
            shape(steel,'M-19 11 L-15 -9 H15 L19 11 12 18 H-12 Z');
            shape('#333355','M-12 17 L-10 -6 H10 L12 17Z');
            shape(brass,'M-20 11 L-11 15 H11 L20 11 V16 L11 21 H-11 L-20 16Z');
            for(const s of [-1,1]){
                c.save();c.scale(s,1);
                shape(cloth,'M11 -9 H19 V8 L15 12 11 8Z');
                shape(brass,'M9 -13 H20 L18 -7 H11Z');
                shape(steel,'M10 -13 L15 -23 20 -13Z');
                jewel(15,-13,1.7,color);
                c.restore();
            }
            shape(cloth,'M-11 -7 L-8 -18 H8 L11 -7 0 -3Z');
            shape(steel,'M-12 -7 H12 L10 8 0 11 -10 8Z');
            shape(dark,'M-6 15 V6 Q0 -3 6 6 V15Z');
            for(let i=-3;i<=3;i+=3)shape(team,'M'+i+' 6v8h1V6Z',0);
            shape(brass,'M-13 -10 L0 -6 13 -10 12 -5 0 0 -12 -5Z');
            if(type===5)shape(brass,'M-13 -12 L-16 -26 -7 -20 0 -30 7 -20 16 -26 13 -12 0 -8Z');
            else shape(brass,'M-10 -13 L0 -25 10 -13 0 -9Z');
            jewel(0,-14,4,color);
        } else if(type===2){
            shape(brass,'M-15 10 L-8 -6 H9 L17 10 0 15Z');
            for(const x of [-12,12]){
                jewel(x,8,7,steel);jewel(x,8,4,team);jewel(x,8,2,brass);
            }
            c.translate(0,attack*3);
            shape(steel,'M-9 4 L-3 -17 13 -13 8 6 Q-2 12 -9 4Z');
            shape(brass,'M-9 -2 Q0 4 11 1 L10 5 Q0 9 -10 2Z');
            jewel(6,-11,11,brass);jewel(6,-11,8,steel);jewel(6,-11,5,dark);
            disk(c,6,-11,attack*5+2,color);
        } else {
            const big=type===3, bow=type===1;
            shape(cloth,'M-9 -1 Q-11 8 -18 15 L0 12 16 16 8 -3Z');
            for(const s of [-1,1]){
                c.save();c.scale(s,1);
                shape(steel,'M2 9 H9 L11 16 H2Z');
                c.restore();
            }
            shape(big?brass:steel,'M-11 -3 H11 L8 11 0 14 -8 11Z');
            shape(cloth,'M-8 1 L0 5 8 1 5 8 0 11 -5 8Z');
            jewel(0,6,2,color);
            if(big){
                shape(brass,'M-10 -5 Q-21 -10 -18 -21 L-11 -14 -5 -12 H6 L13 -14 18 -21 Q20 -7 9 -5Z');
                for(const s of [-1,1]){
                    c.save();c.scale(s,1);c.translate(0,-attack*4);
                    jewel(13,1,7,steel);
                    shape(brass,'M8 3 L17 1 21 5 19 13 10 14 6 10Z');
                    shape(team,'M9 7 L18 5 17 10 10 11Z');
                    c.restore();
                }
            } else if(bow){
                shape(brass,'M9 -16 Q28 0 9 16 L13 7 14 -7Z');
                shape('#fff2c2','M9 -16 L6 0 9 16 5 0Z',0);
                shape(steel,'M2 2 L18 -5 18 -8 24 -7 20 -2 19 -4 3 4Z');
                jewel(11,3,3,brass);
            } else {
                c.save();c.translate(13,5);c.rotate(.18+attack);
                shape(steel,'M-3 -3 V-20 L0 -26 3 -20 V-3Z');
                shape('#4e6696','M0 -23 L2 -19 2 -5 0 -5Z',0);
                shape(brass,'M-6 -5 H6 V-2 H2 V5 H-2 V-2 H-6Z');c.restore();
                shape(brass,'M-21 -1 L-12 -4 -4 -1 -5 9 -12 16 -20 9Z');
                shape(cloth,'M-19 1 L-12 -2 -6 1 -7 8 -12 13 -18 8Z');
                jewel(-12,5,3,color);
                shape(cloth,'M-4 -14 Q-3 -26 13 -20 L6 -18 10 -15 1 -15Z');
            }
            shape(bow?cloth:big?brass:steel,bow?'M-12 0 Q-16 -14 0 -22 Q16 -14 12 0 L0 4Z':
                'M-10 -1 Q-15 -17 0 -17 Q15 -17 10 -1 L0 4Z');
            shape(dark,'M-9 -8 Q0 -5 9 -8 L7 -1 0 2 -7 -1Z');
            for(const s of [-1,1]){
                c.save();c.scale(s,1);
                shape(color,'M2 -5 L8 -6 6 -3 2 -2Z',0);c.restore();
            }
            if(!bow)shape(big?steel:brass,'M-3 -16 L0 -19 3 -16 1 -7 0 1 -1 -7Z');
            if(big)shape('#ce5b2b','M-9 -4 L-4 0 4 0 9 -4 8 4 4 3 0 8 -4 3 -8 4Z');
        }
        c.restore();
    }
    const field=document.createElement('canvas');
    field.width=0;
    function terrain(){
        field.width=800;field.height=1000;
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
                const halo=c.createRadialGradient(x,y,25,x,y,65);
                halo.addColorStop(0,y<250?'#fd468738':'#38dfff38');halo.addColorStop(1,'#100d2200');
                c.fillStyle=halo;c.fillRect(x-65,y-65,130,130);
                disk(c,x,y,37,'#ffffff14');disk(c,x,y,35,'#171c37');
                c.strokeStyle=y<250?'#ff7b9588':'#78d2ee88';c.lineWidth=1;
                for(let k=0;k<8;k++){
                    c.beginPath();c.arc(x,y,34,k*Math.PI/4,k*Math.PI/4+0.58);c.stroke();
                }
                disk(c,x,y,31,y<250?'#612d4b':'#165371');
            }
        }
        poly(c,'#080920',0,219,140,231,200,215,260,231,400,219,400,281,260,269,200,285,140,269,0,281);
        for(let i=0;i<140;i++) disk(c,(i*137)%400,232+(i*29)%36,i%3*0.52,'#cab6ff99');
        // Скальные берега, опоры и подвесные мосты.
        for(const side of [0,1]){
            c.save();
            if(side){c.translate(400,500);c.rotate(Math.PI);}
            for(let i=0;i<26;i++){
                const x=i*16,y=219+Math.sin(i*.65)*5;
                poly(c,'#090e25',x,y-6,x+18,y-5,x+15,y+9,x+5,y+14,x,y+7);
                poly(c,'#444474',x,y-6,x+7,y-10,x+18,y-5,x+14,y+3,x+4,y+4);
                poly(c,'#7675a1',x,y-6,x+7,y-10,x+18,y-5,x+6,y-7);
            }
            for(let i=0;i<17;i++){
                const x=6+Math.round(22*Math.sin(i*17.12)**2),y=14+i*12+Math.sin(i*2.7)*6,h=7+Math.sin(i*3.65)**2*18;
                disk(c,x,y,10,'#090d2355');
                poly(c,side?'#18649c':'#793969',x-6,y,x-5,y-h,x,y-h-6,x+6,y-h,x+7,y,x,y+4);
                poly(c,side?'#55ceea':'#ff829c',x-5,y-h,x,y-h-6,x+6,y-h,x,y-h+4);
                poly(c,'#17183977',x,y-h+4,x+6,y-h,x+7,y,x,y+4);
            }
            c.restore();
        }
        for(const x of [99,301]){
            const g=c.createLinearGradient(x-29,0,x+29,0);
            ['#573041','#ce8257','#f1b273','#af6445','#502433'].forEach((col,i)=>g.addColorStop(i/4,col));
            c.fillStyle='#24152b';c.fillRect(x-30,211,60,78);
            for(let i=0;i<10;i++){
                c.fillStyle=g;c.fillRect(x-28,211+i*8,56,7);
                c.fillStyle='#ffe1a875';c.fillRect(x-26,211+i*8,52,1);
                for(const s of [-1,1])disk(c,x+s*22,215+i*8,1.3,'#49263b');
            }
            for(const s of [-1,1])for(const y of [212,250,288]){
                disk(c,x+28*s,y,6,'#1c112b');disk(c,x+28*s,y,4.5,'#c28a57');
                disk(c,x+28*s-1,y-1,2.4,'#ffe196');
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
    // Атлас 160×160: 6 типов на команду, 8 кадров шага и 4 кадра удара.
    // Держим декодированные картинки только пока открыта игра.
    let art=null;
    function loadArt(){
        if(!field.width)terrain();
        const set=art={};
        for(const name of ['arena','atlas']){
            const image=new Image();
            image.onload=()=>{
                if(art!==set || !dialog.open)return;
                if(name==='arena'){
                    const layer=field;
                    layer.width=800;layer.height=1000;
                    const c=layer.getContext('2d');
                    c.imageSmoothingQuality='high';
                    c.drawImage(image,0,0,800,1000);
                }else set.atlas=image;
                if(name==='atlas')buttons.forEach(paintCard);
                draw();
            };
            image.src='assets/royale/'+name+'.webp?v=1';
        }
    }
    function stamp(c,type,enemy,x,y,size,index=0,mirror=false){
        c.save();c.translate(x,y);
        if(mirror)c.scale(-1,1);
        c.drawImage(art.atlas,index*160,(type+(enemy?6:0))*160,160,160,-size/2,-size/2,size,size);
        c.restore();
    }
    function model(u,x,y,enemy){
        const {type,radius:r}=u;
        const size=[40,35,52,59,76,88][type];
        const attack=(u.delay-u.cd)/.29;
        let index=0;
        if(!u.tower && attack<1)index=8+Math.max(0,Math.floor(attack*4));
        else if(u.speed)index=Math.floor(u.walk*1.35)%8;
        const shadow=y+size*.28;
        ctx.save();
        ctx.fillStyle='#07031866';
        ctx.beginPath();ctx.ellipse(x+1,shadow,r*1.22,r*.54,0,0,Math.PI*2);ctx.fill();
        if(!u.tower){
            ctx.strokeStyle=sides[Number(enemy)];ctx.lineWidth=1.35;
            ctx.beginPath();ctx.ellipse(x,shadow,r*1.15,r*.53,0,0,Math.PI*2);ctx.stroke();
        }
        const mirror=u.tower ? enemy : u.target && Math.abs(u.target.x-x)>8 ? u.target.x<x : enemy;
        if(u.flash>0)ctx.filter='brightness(1.7)';
        stamp(ctx,type,enemy,x,y-(u.tower?3:0),size,index,mirror);
        ctx.restore();
    }
    function paintCard(btn,i){
        const c=btn.querySelector('canvas').getContext('2d');
        c.clearRect(0,0,160,104);
        const glow=c.createRadialGradient(80,52,5,80,52,78);
        glow.addColorStop(0,['#f79d57','#91c9ef','#ffbb30','#d47cff'][i]);
        glow.addColorStop(1,'#11152e00');
        c.fillStyle=glow;c.fillRect(0,0,160,104);
        if(!art?.atlas){
            sprite(c,i,sides[0],80,60,2.4);
        }else if(i===1){
            stamp(c,1,false,105,47,105,0,true);
            stamp(c,1,false,65,57,123);
        }else stamp(c,i,false,84,53,[126,0,151,143][i]);
    }
    function projectile(p){
        const angle=Math.atan2(p.v.y-p.y,p.v.x-p.x);
        ctx.save();
        ctx.translate(p.x,p.y);ctx.rotate(angle);
        if(p.type===2){
            poly(ctx,'#ff9944a8',-24,0,-1,-5,-1,5);
            disk(ctx,0,0,5,'#ffca65');
            disk(ctx,0,0,4,'#27203b');
            disk(ctx,0,-1.7,1.6,'#a5acc9');
        }else if(p.type===0 || p.type===3){
            ctx.strokeStyle='#fff4c9';ctx.lineWidth=2;
            ctx.beginPath();ctx.arc(-8,0,10,-1,1);ctx.stroke();
        }else{
            poly(ctx,p.color,-16,-3,-9,0,-16,3,-14,0);
            ctx.fillStyle='#ffdd8a';ctx.fillRect(-13,-.8,14,1.6);
            poly(ctx,'#fffdf4',-2,-3,5,0,-2,3);
        }
        ctx.restore();
    }
    function burst(p){
        const f=1-p.t/p.duration;
        ctx.save();ctx.translate(p.x,p.y);
        ctx.globalAlpha=1-f;
        if(p.breaking){
            for(let i=0;i<15;i++){
                const x=Math.cos(i*2.4)*(13+i*1.6)*f;
                const y=Math.sin(i*2.4)*20*f-19*Math.sin(f*Math.PI);
                disk(ctx,x,y,4+8*f,'#aaa7c777');
                ctx.fillStyle=[p.color,'#ffcf6a','#514566'][i%3];
                ctx.fillRect(x-2,y-2,5,5);
            }
        }else{
            ctx.strokeStyle=p.color;ctx.lineWidth=1.6;
            ctx.beginPath();ctx.ellipse(0,0,4+20*f,3+14*f,0,0,Math.PI*2);ctx.stroke();
            for(let i=0;i<8;i++){
                ctx.rotate(Math.PI/4);
                poly(ctx,i%2?p.color:'#fff7cf',4+12*f,-1,11+14*f,0,4+12*f,1);
            }
        }
        ctx.restore();
    }
    function draw(){
        ctx.drawImage(field,0,0,400,500);
        if(state==='battle' && selected!==null){
            ctx.fillStyle='#56eaff0b';ctx.fillRect(24,283,352,195);
            ctx.strokeStyle='#69f5ff77';ctx.setLineDash([6,6]);ctx.strokeRect(24,283,352,195);ctx.setLineDash([]);
            if(pointer){
                const {x,y}=pointer;
                disk(ctx,x,y,17,valid(me,selected,x,projectY(y))?'#62ffee77':'#ff516577');
            }
        }
        for(const u of [...units].sort((a,b)=>projectY(a.y)-projectY(b.y))){
            const {x,type,side,radius:r}=u, y=projectY(u.y);
            const color=u.flash>0?'white':sides[side^me];
            if(art?.atlas)model(u,x,y,side!==me);
            else {
                disk(ctx,x,y+6,r,'#05091d99');
                sprite(ctx,type,color,x,y+Math.sin(u.walk)*1.3,r/(u.tower?18:13),side!==me,Math.max(0,1-(u.delay-u.cd)*5));
            }
            const w=u.tower?56:r*2+5, top=y-[21,19,23,26,38,42][type];
            ctx.fillStyle='#080b21';ctx.fillRect(x-w/2-1,top-1,w+2,6);
            ctx.fillStyle=color;ctx.fillRect(x-w/2,top,w*u.hp/u.max,4);
            if(u.tower){
                ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.fillStyle='white';
                ctx.lineWidth=3;ctx.strokeStyle='#151329';ctx.strokeText(Math.ceil(u.hp),x,Math.max(11,top-4));
                ctx.fillText(Math.ceil(u.hp),x,Math.max(11,top-4));
            }
        }
        ctx.save();
        if(me){ctx.translate(0,500);ctx.scale(1,-1);}
        shots.forEach(projectile);
        sparks.forEach(burst);
        ctx.restore();
    }

    function hud(){
        const left=Math.ceil(time);
        get('output').textContent=(left<=60?'×2  ':'')+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
        get('meter').value=energy[me];
        get('.sky-controls b').textContent='⚡ '+Math.floor(energy[me]);
        const wait=Math.ceil(cooldown[me][selected]||0);
        const info=duel?.error?'Восстанавливаем соединение…':performance.now()<hintUntil?'Выберите свободное место внизу':selected===null?'Выберите карту': wait?'Карта готова через '+wait+' с':
            energy[me]<cards[selected][3]?'Не хватает энергии':cards[selected][4];
        if(get('.sky-controls span').textContent!==info) get('.sky-controls span').textContent=info;
        buttons.forEach((b,i)=>{
            b.setAttribute('aria-pressed',String(selected===i));
            b.classList.toggle('waiting',energy[me]<cards[i][3] || cooldown[me][i]>0);
        });
    }
    function tick(now){
        if(state!=='battle')return;
        let dt=Math.min((now-last)/1000,0.25);
        last=now;
        if(duel)advance(duel,now);
        else while(dt>0 && state==='battle'){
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
        if(mode==='end' && duel){duel.done=true;clearTimeout(duel.timer);}
        if(mode==='pause')stopSounds();
        panel.hidden=mode==='battle';
        get('[data-pause]').disabled=!!duel||mode!=='battle';
        hud();draw();
        if(mode==='battle'){
            last=performance.now();lastHud=0;
            frame=requestAnimationFrame(tick);
            return;
        }
        const count=s=>units.filter(u=>u.tower&&u.side===s).length;
        const desc=mode==='end'?'Осталось башен • Вы '+count(me)+(duel?' / Соперник ':' / Бот ')+count(1-me):
            'Вы играете за голубых. Выберите карту и нажмите на своей половине арены. Сломайте главную башню или сохраните больше башен за 3 минуты. При равенстве решает их здоровье.';
        get('article div').innerHTML='<small>АРЕНА 01　 /　 ЗВЁЗДНЫЙ РАЗЛОМ</small><h2>'+title+'</h2><p>'+desc+'</p><button>'+
            (mode==='pause'?'Продолжить':mode==='end'?(duel?'В меню':'Реванш'):'В бой против бота')+'</button>';
        get('article button').onclick=()=>{
            if(mode==='end' && duel){finishDuel();reset();show('intro','GSKY Royale');return;}
            if(mode==='end')reset();
            show('battle');sound('deploy');
        };
        if(mode==='intro'){
            const btn=document.createElement('button');
            btn.className='sky-duel';btn.textContent='С игроком';btn.onclick=lobby;
            get('article div').append(btn);
        }
        get('article button').focus();
    }
    function point(e){
        const r=board.getBoundingClientRect();
        return {x:(e.clientX-r.left)*400/r.width,y:(e.clientY-r.top)*500/r.height};
    }
    function place(p){
        if(state!=='battle'||selected===null)return;
        if(duel){
            const x=Math.round(p.x),y=Math.round(p.y);
            if(!valid(me,selected,x,projectY(y)))hintUntil=performance.now()+1200;
            else if(energy[me]>=cards[selected][3] && !(cooldown[me][selected]>0) && !duel.error){
                duel.queue.push({type:selected,x,y});poll(duel);selected=null;
            }
        } else if(play(0,selected,p.x,p.y)) {selected=null;hintUntil=0;}
        else if(!valid(0,selected,p.x,p.y)) hintUntil=performance.now()+1200;
        pointer=null;
        draw();hud();
    }
    buttons.forEach((btn,i)=>{
        paintCard(btn,i);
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
    const pause=()=>{if(!duel && state==='battle')show('pause','Пауза');};
    get('[data-pause]').onclick=pause;
    get('[data-close]').onclick=()=>dialog.close();
    dialog.oncancel=e=>{if(state==='battle' && !duel){e.preventDefault();pause();}};
    window.addEventListener('pagehide',()=>{if(duel)dialog.close();finishDuel(true);});
    dialog.onclose=()=>{art=null;field.width=0;finishDuel(true);stopSounds();state='closed';cancelAnimationFrame(frame);};
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
    window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close();});
    window.openSkyRoyale=()=>{
        if(dialog.open)return;
        initSounds();reset();dialog.showModal();loadArt();show('intro','GSKY Royale');
    };
})();
