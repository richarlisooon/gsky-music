/* G-SKY. Визуализация звука главной страницы. */
(function homeSignal() {
    'use strict';
    const host = document.getElementById('home-header-wave');
    const card = document.getElementById('wave-equalizer');
    const player = document.getElementById('audioPlayer');
    if (!host || !player || host.querySelector('canvas')) return;

    const canvas = document.createElement('canvas');
    const mini = document.createElement('canvas');
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    const icon = mini.getContext('2d');
    if (!ctx || !icon) return;
    host.replaceChildren(canvas);
    if (card) {
        card.setAttribute('aria-hidden', 'true');
        card.replaceChildren(mini);
    }

    const root = document.documentElement;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const {sin, cos, exp, PI, min, max, abs} = Math;
    const clamp = n => min(1, max(0, n));
    const tau = 2 * PI;
    let analyser, tap, bins, width, height, iconWidth, iconHeight, cardInk;
    let small = false, economy = false, headerVisible = true, cardVisible = !!card, dirty = true;
    let raf = 0, last = 0, phase = 0, body = 0, middle = 0, air = 0, hit = 0, average = 0;
    let wasPlaying = false, settling = 0;
    const particles = Array.from({length: 105}, (_, i) => ({
        x: ((i+1) * 0.61803398875) % 1, depth: sin(i*53.61), size: 0.38 + 0.87 * sin(i * 3.78)**4
    }));

    // A read-only branch from the site's existing limiter. No second source,
    // playback context, audio request or extra connection to the speakers.
    function attach() {
        const node = typeof _limiter !== 'undefined' && _limiter;
        if (!node || node === tap) return;
        try {
            const next = node.context.createAnalyser();
            next.fftSize = 2048;
            next.smoothingTimeConstant = 0.32;
            node.connect(next);
            if (tap && analyser) tap.disconnect(analyser);
            tap = node;
            analyser = next;
            bins = new Float32Array(next.frequencyBinCount);
        } catch (_) { /* The player must continue even without spectrum data. */ }
    }
    function detach() {
        if (tap && analyser) {
            try { tap.disconnect(analyser); } catch (_) {}
            tap = analyser = bins = null;
        }
    }

    // Band power from the FFT, compensated for the player's volume.
    // The soft knee leaves room for loud kicks without pinning the ribbon.
    function band(lo, hi, scale) {
        const step = analyser.context.sampleRate / analyser.fftSize;
        const top = min(bins.length, Math.ceil(hi / step));
        let power = 0;
        for (let i=max(1,Math.ceil(lo/step)); i<top; ++i) {
            if (bins[i] > -95) power += 10 ** (bins[i] * 0.1);
        }
        const level = Math.sqrt(power) / max(.035,player.volume);
        return level / (level + scale);
    }
    const follow = (a,b,dt,fall) => a+(b-a)*(1-exp(-dt/(b>a ? .026 : fall)));
    function measure(active,dt) {
        let low=0, voice=0, high=0;
        if (active) {
            attach();
            if (analyser && analyser.context.state === 'running') {
                analyser.getFloatFrequencyData(bins);
                low = band(24,190,.033);
                voice = band(190,2450,.034);
                high = band(2450,14500,.016);
            }
        }
        average += (low-average)*(1-exp(-dt/.34));
        hit = max(hit*exp(-dt/.135),clamp((low-average-.035)*2.65));
        body = follow(body,low,dt,.16);
        middle = follow(middle,voice,dt,.125);
        air = follow(air,high,dt,.09);
        phase += dt*(.34*body+1.24*middle+.64*air+1.95*hit);
    }

    // All filaments use just three horizontal gradients. Accumulate their
    // intensities in reusable planes, then present one transparent bitmap.
    // No repeated blending of overlapping vector strokes on the GPU.
    let pixels, front, rear, glint, palette, W, H, sx, sy, geometryKey='', paletteKey='';
    let rgba, firstRow, lastRow;
    let iconDirty=true, mainDirty=true, iconActive=false;
    const paletteCanvas = document.createElement('canvas');
    const paletteCtx = paletteCanvas.getContext('2d',{willReadFrequently:true});

    function resize() {
        dirty=false;
        width=host.clientWidth;
        height=host.clientHeight;
        if(!width || !height) return;
        small=width<540;
        economy=root.classList.contains('perf-mode');
        const ratio=min(devicePixelRatio||1, economy ? 1.25 : 2, Math.sqrt(320000/(width*height)));
        const iw=card?.clientWidth||0, ih=card?.clientHeight||0;
        const key=[width,height,ratio,iw,ih,economy].join('/');
        const css=getComputedStyle(host);
        const first=css.getPropertyValue('--gradient-start').trim() || '#00ff9d';
        const second=css.getPropertyValue('--gradient-end').trim() || '#7a04eb';
        const end=root.dataset.theme==='vampire' ? '#ff5042' : second;
        const fade=innerWidth<=660 ? .11 : .19;
        const color=css.getPropertyValue('--text-on-primary').trim() || '#fff';
        const colors=[first,end,fade,color].join('/');
        if (key===geometryKey && colors===paletteKey) return;
        if (key!==geometryKey) {
            geometryKey=key;
            W=canvas.width=max(1,Math.round(width*ratio));
            H=canvas.height=max(1,Math.round(height*ratio));
            sx=W/width; sy=H/height;
            pixels=ctx.createImageData(W,H);
            rgba=new Uint32Array(pixels.data.buffer);
            firstRow=new Int32Array(W);
            lastRow=new Int32Array(W);
            front=new Float32Array(W*H);
            rear=new Float32Array(W*H);
            glint=new Float32Array(W*H);
            iconWidth=iw; iconHeight=ih;
            mini.width=Math.round(iw*ratio);
            mini.height=Math.round(ih*ratio);
            icon.setTransform(ratio,0,0,ratio,0,0);
            icon.lineCap=icon.lineJoin='round';
            prepareBrush();
        }
        paletteKey=colors;
        cardInk=color;
        paletteCanvas.width=W;
        paletteCanvas.height=3;
        function gradient(row,stops) {
            const g=paletteCtx.createLinearGradient(0,0,W,0);
            stops.forEach(([at,col])=>g.addColorStop(at,col));
            paletteCtx.fillStyle=g;
            paletteCtx.fillRect(0,row,W,1);
        }
        gradient(0,[[0,first],[.23,first],[.51,end],[.73,first],[1,end]]);
        gradient(1,[[0,end],[.31,end],[.62,first],[.92,end],[1,first]]);
        gradient(2,[[0,first],[.29,'#fff'],[.46,first],[.65,'#fff'],[.8,end],[1,first]]);
        // Read a 3-row palette only on theme/size changes. The edge fade
        // lives in the output alpha, so no extra CSS mask surface is needed.
        palette=paletteCtx.getImageData(0,0,W,3).data;
        for(let x=0;x<W;x++) {
            const u=(x+.5)/W;
            palette[4*x+3]=255*min(1,u/fade,(1-u)/.11);
        }
        mainDirty=iconDirty=true;
    }

    // Precompute the radial profile of the same three halos plus the core.
    // Each entry represents 1/32 CSS pixel of distance from the contour.
    const halo=new Float32Array(512);
    function prepareBrush() {
        const aa=.5/sy;
        for(let i=0;i<halo.length;i++) {
            const d=i/32;
            const coverage=w=>clamp((w*.5+aa-d)*sy);
            halo[i]=coverage(small?1.9:2.7)*.45+(economy?0:
                  coverage(small?16:27)*.02+coverage(small?10:15)*.047+coverage(small?5:8)*.085);
        }
    }

    // Keep each vertical span contiguous in the three accumulation buffers.
    // Track the union of all strokes and sparkles in each column. Only the
    // final output needs to be row-major for the browser.
    const count=152, line=new Float32Array(count+1);
    function trace(plane,alpha,edge,highlight) {
        const thickness=edge ? (small ? .9 : 1.28) : (small ? .6 : .8);
        const glow=highlight?glint:plane;
        const outer=economy?2:small?9:15;
        let x=0;
        for(let i=1;i<=count;i++) {
            const end=Math.round(i*W/count);
            const slope=(line[i]-line[i-1])*count/width;
            const normal=sy*Math.sqrt(1+slope*slope);
            const half=thickness*.5*normal;
            const reach=edge ? outer*normal : half+.5;
            const inv=32/normal;
            const step=slope*sy/sx;
            let y=line[i-1]*sy + (x+.5-(i-1)*W/count)*step;
            for(;x<end;x++,y+=step) {
                const from=max(0,Math.ceil(y-reach-.5));
                const to=min(H-1,Math.floor(y+reach-.5));
                if(from<firstRow[x]) firstRow[x]=from;
                if(to>lastRow[x]) lastRow[x]=to;
                const base=x*H;
                if(edge) {
                    for(let row=from;row<=to;row++) {
                        const p=base+row;
                        const dist=abs(row+.5-y);
                        plane[p]+=alpha*halo[(dist*inv)|0];
                        if(dist<half+.5) glow[p]+=alpha*min(1,half+.5-dist);
                    }
                } else {
                    for(let row=from;row<=to;row++) {
                        const coverage=min(1,half*2,half+.5-abs(row+.5-y));
                        plane[base+row]+=alpha*coverage;
                    }
                }
            }
        }
    }

    function present() {
        const dst=pixels.data, stride=W*4;
        // Clear all four channels in one pass so old highlights never linger.
        rgba.fill(0);
        for(let x=0;x<W;x++) {
            const i=x*4, j=i+stride, k=j+stride;
            const red=palette[i],green=palette[i+1],blue=palette[i+2];
            const red2=palette[j],green2=palette[j+1],blue2=palette[j+2];
            const red3=palette[k],green3=palette[k+1],blue3=palette[k+2];
            const fade=palette[i+3];
            const start=firstRow[x], end=x*H+lastRow[x];
            for(let p=x*H+start, at=i+start*stride; p<=end; ++p,at+=stride) {
                const a=front[p], b=rear[p], c=glint[p];
                const opacity=min(1,a+b+c);
                if(opacity<.001) continue;
                dst[at+3]=opacity*fade;
                // A single, unsaturated filament already has its final RGB.
                if(c===0 && opacity<1) {
                    if(b===0) {
                        dst[at]=red;dst[at+1]=green;dst[at+2]=blue;
                        continue;
                    }
                    if(a===0) {
                        dst[at]=red2;dst[at+1]=green2;dst[at+2]=blue2;
                        continue;
                    }
                }
                const scale=1/opacity;
                dst[at]=(red*a+red2*b+red3*c)*scale;
                dst[at+1]=(green*a+green2*b+green3*c)*scale;
                dst[at+2]=(blue*a+blue2*b+blue3*c)*scale;
            }
        }
        ctx.putImageData(pixels,0,0);
    }

    // Interpolate fine filaments between the two twisting edges of each ribbon.
    // One contour calculation per x, shared by every filament and spark.
    const top=new Float32Array(count+1), bottom=new Float32Array(count+1);
    const arc=new Float32Array(count+1);
    function fitY(y) {
        const d=y-height*.5;
        const edge=height*.31;
        if(abs(d)<=edge) return y;
        const margin=height*.115;
        return height*.5+Math.sign(d)*(edge+margin*Math.tanh((abs(d)-edge)/margin));
    }
    function ribbon(back) {
        const t=phase, level=.31*body+.25*middle+.26*hit;
        const scale=height*(back ? .112+.11*middle+.048*air : .188+.195*level+.088*hit);
        const angle=(back ? -.72*t+2.35 : t+.3);
        const twist=(back ? 1.75 : 1.17) + .58*sin(.64*t) + .5*body;
        const lobes=back ? 2.15 : 2.42;
        for(let i=0;i<=count;i++) {
            const u=i/count, x=tau*u, env=sin(PI*u);
            const a=x*lobes-angle+.56*sin(x*1.55+.47*t);
            const dist=scale*env;
            const fold=(.13+.095*middle)*sin(x*4.4-1.42*t) + .066*air*sin(x*9.3+t*2);
            const center=height*.5+dist*(.24*cos(x*1.3+.86*t)+fold);
            top[i]=center+dist*(sin(a)+.21*cos(a*1.73+.45*t));
            bottom[i]=center+dist*(.85*sin(a+twist+.63*cos(1.43*x+t))-.19*cos(x*3.1-t*.58));
            arc[i]=dist*(.47+.35*air)*sin(1.45*x+.94*t+1);
        }
        const plane=back?rear:front;
        const steps=back?(economy ? 5 : 10):(economy ? 10 : small ? 16 : 23);
        const alpha=back ? .56 : .82+.18*hit;
        for(let j=0;j<=steps;j++) {
            const k=j/steps, f=k*k*(3-2*k), bend=4*f*(1-f);
            
            for(let i=0;i<=count;i++) {
                const y=top[i]+f*(bottom[i]-top[i])+bend*arc[i];
                line[i]=fitY(y);
            }
            const edge=j===0 || j===steps;
            trace(plane,edge ? alpha : alpha*(.31+.14*cos(k*PI)**2),edge,j===0);
        }
    }
    function sparkles() {
        const n=small?58:particles.length;
        for(let i=0;i<n;i++) {
            const p=particles[i], u=(p.x+phase*(.025+.012*p.depth))%1;
            const env=sin(PI*u), edge=(i%2 ? top : bottom);
            const at=u*count, idx=Math.floor(at);
            const y=edge[idx]+(at-idx)*(edge[idx+1]-edge[idx])+
                p.depth*height*env*(.16+.1*air)*(.75+.25*sin(phase+p.x*51));
            const r=p.size*(.74+.44*air+.4*hit);
            const power=env*(.31+.43*cos(phase*1.8+i*12.23)**4+.24*hit);
            const cx=u*W, cy=fitY(y)*sy, size=r*sy;
            const bottomRow=min(H-1,Math.floor(cy+size));
            const right=min(W-1,Math.floor(cx+size));
            for(let row=max(0,Math.floor(cy-size));row<=bottomRow;row++) {
                for(let col=max(0,Math.floor(cx-size));col<=right;col++) {
                    const d=Math.sqrt((col+.5-cx)**2+(row+.5-cy)**2);
                    glint[col*H+row]+=power*clamp(size+.5-d);
                    if(row<firstRow[col]) firstRow[col]=row;
                    if(row>lastRow[col]) lastRow[col]=row;
                }
            }
        }
    }
    function drawIcon() {
        if(!card || !iconWidth || !iconHeight) return;
        const smart=smartActive();
        const w=iconWidth, h=iconHeight;
        const t=smart?phase*1.7:0;
        icon.clearRect(0,0,w,h);
        icon.strokeStyle=cardInk;
        for(let i=-1;i<=1;i++) {
            icon.beginPath();
            for(let j=0;j<=44;j++) {
                const u=j/44, a=sin(PI*u);
                const y=h*.5+a*h*(.155+(smart ? .1*body+.09*hit : 0))*sin(u*9.95-t+i*.82)+i*h*.125;
                icon.lineTo(1.5+(w-3)*u,y);
            }
            icon.globalAlpha=i===0?1:.64;
            icon.lineWidth=i===0?2.45:1.55;
            icon.stroke();
        }
    }
    function smartActive() {
        return !!(window.isSmartModeActive || window.SmartPlayer?.isActive || window.smartPlayer?.isActive);
    }
    function paint() {
        if(headerVisible && mainDirty) {
            front.fill(0);rear.fill(0);glint.fill(0);
            firstRow.fill(H);lastRow.fill(-1);
            ribbon(true);
            ribbon(false);
            if(!economy) sparkles();
            present();
            mainDirty=false;
        }
        const smart=smartActive();
        if(cardVisible && (iconDirty || smart!==iconActive)) {
            drawIcon();
            iconActive=smart;
            iconDirty=false;
        }
    }

    // 30 fps at normal load, 20 in the site's economy mode. Elapsed time
    // drives motion, so a lower render rate doesn't slow the music response.
    let lastSlot=-1;
    function sleep() { detach(); last=0; lastSlot=-1; wasPlaying=false; settling=0; }
    function tick(now) {
        raf=0;
        if(document.hidden || (!headerVisible && !cardVisible)) { sleep(); return; }
        if(dirty) resize();
        if(!width || !height) { sleep(); return; }
        const smart=smartActive();
        const active=(headerVisible || (cardVisible && smart)) && !reduce.matches && !player.paused &&
            !player.ended && !player.seeking && !player.muted && player.volume>0 && player.readyState>=2;
        if(active!==wasPlaying) {
            wasPlaying=active;
            settling=active?0:now+650;
            lastSlot=-1;
            if(!active) detach();
        }
        // Use the same rAF time slots as the transport below. Two independent
        // 30 Hz clocks could otherwise keep the compositor running at 60 Hz.
        const slot=Math.floor(now*(economy?20:30)/1000);
        const done=!active && (now>=settling || reduce.matches);
        if(slot!==lastSlot || done || (headerVisible && mainDirty) || (cardVisible && iconDirty)) {
            const dt=last?min(.085,(now-last)/1000):.025;
            last=now;
            lastSlot=slot;
            const moving=body+middle+air+hit>0;
            measure(active,dt);
            if(done || body+middle+air+hit<.0005) body=middle=air=hit=average=0;
            if(moving || body+middle+air+hit>0) {
                if(headerVisible) mainDirty=true;
                if(cardVisible && smart) iconDirty=true;
            }
            paint();
        }
        if(!done) wake();
        else { last=0; lastSlot=-1; }
    }
    function wake() { if(!raf) raf=requestAnimationFrame(tick); }
    function refresh() { dirty=true; wake(); }
    for (const name of ['playing','play','pause','volumechange','ended','waiting','canplay','emptied','seeking','seeked','error']) {
        player.addEventListener(name,wake);
    }
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden) { cancelAnimationFrame(raf);raf=0;sleep(); }
        else refresh();
    });
    if(window.IntersectionObserver) {
        const io=new IntersectionObserver(entries=>{
            for (const e of entries) {
                if(e.target===host) mainDirty=headerVisible=e.isIntersecting;
                if(e.target===card) iconDirty=cardVisible=e.isIntersecting;
            }
            lastSlot=-1;
            refresh();
        });
        io.observe(host);
        if(card) io.observe(card);
    }
    if(window.ResizeObserver) {
        const ro=new ResizeObserver(refresh);
        ro.observe(host);
        if(card) ro.observe(card);
    }
    const changes=new MutationObserver(refresh);
    changes.observe(root,{attributes:true,attributeFilter:['data-theme','style','class']});
    const button=document.getElementById('main-smart-wave-btn');
    if(button) changes.observe(button,{attributes:true,attributeFilter:['class']});
    window.addEventListener('resize',refresh,{passive:true});
    window.addEventListener('pageshow',refresh);
    reduce.addEventListener?.('change',refresh);
    refresh();
})();

/* Home header: greeting */
(function () {
    function greetingByTime() {
        var h = new Date().getHours();
        if (h >= 5 && h < 12) return 'Доброе утро';
        if (h >= 12 && h < 18) return 'Добрый день';
        if (h >= 18 && h < 23) return 'Добрый вечер';
        return 'Доброй ночи';
    }

    function updateGreeting() {
        var title = document.getElementById('home-header-title');
        var sub = document.getElementById('home-header-sub');
        if (!title) return;
        var name = '';
        try {
            var raw = localStorage.getItem('currentUser');
            var user = raw ? JSON.parse(raw) : null;
            name = user && user.username ? String(user.username) : '';
        } catch (e) {}
        var hello = greetingByTime();
        title.textContent = name ? hello + ', ' + name : hello;
        if (sub) sub.textContent = name ? 'Что послушаем сегодня?' : 'Войди, чтобы оценивать треки и играть';
    }
    updateGreeting();
    document.addEventListener('DOMContentLoaded', updateGreeting);

    // Вход, выход и смена аккаунта пишут/удаляют currentUser в localStorage —
    // ловим это сразу, чтобы шапка менялась без перезагрузки страницы.
    if (!window.__homeGreetingHooked) {
        window.__homeGreetingHooked = true;
        var proto = Storage.prototype;
        var origSet = proto.setItem, origRemove = proto.removeItem, origClear = proto.clear;
        var later = function () { setTimeout(function () { if (window.updateHomeGreeting) window.updateHomeGreeting(); }, 0); };
        proto.setItem = function (k) { var r = origSet.apply(this, arguments); if (k === 'currentUser') later(); return r; };
        proto.removeItem = function (k) { var r = origRemove.apply(this, arguments); if (k === 'currentUser') later(); return r; };
        proto.clear = function () { var r = origClear.apply(this, arguments); later(); return r; };
        // вход/выход в другой вкладке
        window.addEventListener('storage', function (e) { if (!e.key || e.key === 'currentUser') later(); });
    }
    window.updateHomeGreeting = updateGreeting;
})();

/* ============================================================================
   Section: home page charts and activity
   ============================================================================ */

function updateSmartPlayerCard() {
    const titleEl = document.getElementById('smart-track-title');
    const artistEl = document.getElementById('smart-track-artist');
    const coverEl = document.getElementById('smart-track-cover');
    // Карточка умной волны
    const waveTitleEl = document.getElementById('wave-track-title');
    const waveArtistEl = document.getElementById('wave-track-artist');
    const waveCoverEl = document.getElementById('wave-track-cover');
    const isSmartActive = (window.SmartPlayer && window.SmartPlayer.isActive) || !!window.isSmartModeActive;
    MusicAwards.mark(waveTitleEl?.closest('.smart-player-card'), 'track', isSmartActive ? currentTrackData?.trackId ?? currentTrackData?.id : null);

    // Сбрасываем обложку и текст карточки волны, если смарт выключен —
    // возвращаем ровно то состояние, которое было в разметке до
    // первого включения волны (плейсхолдер, а не пустую строку).
    if (!isSmartActive) {
        if (waveCoverEl) waveCoverEl.style.backgroundImage = '';
        if (waveTitleEl) waveTitleEl.textContent = 'Нажмите «Включить волну»';
        if (waveArtistEl) waveArtistEl.textContent = 'адаптируется под ваши вкусы';
    }

    if (typeof currentTrackData !== 'undefined' && currentTrackData && currentTrackData.trackTitle) {
        // Обновляем карточку активного режима
        if (isSmartActive) {
            if (waveTitleEl) waveTitleEl.textContent = currentTrackData.trackTitle;
            if (waveArtistEl) waveArtistEl.textContent = currentTrackData.artist || '';
            if (waveCoverEl && currentTrackData.cover) {
                waveCoverEl.style.backgroundImage = `url('${currentTrackData.cover}')`;
                waveCoverEl.style.display = '';
            }
        } else {
            if (titleEl) titleEl.textContent = currentTrackData.trackTitle;
            if (artistEl) artistEl.textContent = currentTrackData.artist || '';
            if (coverEl && currentTrackData.cover) coverEl.style.backgroundImage = `url('${currentTrackData.cover}')`;
        }
    }

    // Обновляем вид кнопки волны
    _updateWaveButtonState();
}

function _updateWaveButtonState() {
    const btn = document.getElementById('main-smart-wave-btn');
    const label = document.getElementById('main-smart-wave-label');
    if (!btn || !label) return;

    const isActive = (window.SmartPlayer && window.SmartPlayer.isActive) || window.isSmartModeActive;
    const svg = btn.querySelector('svg');
    if (isActive) {
        label.textContent = ' ОСТАНОВИТЬ ВОЛНУ ';
        btn.classList.add('active-wave');
        btn.style.background = 'var(--accent-primary)';
        btn.style.borderColor = 'var(--accent-primary)';
        label.style.color = 'var(--text-on-primary)';
        if (svg) {
            svg.style.stroke = 'var(--text-on-primary)';
            svg.querySelectorAll('path').forEach(p => p.style.stroke = 'var(--text-on-primary)');
        }
    } else {
        label.textContent = ' ВКЛЮЧИТЬ ВОЛНУ ';
        btn.classList.remove('active-wave');
        btn.style.background = 'transparent';
        btn.style.borderColor = 'var(--accent-primary)';
        label.style.color = '';
        if (svg) {
            svg.style.stroke = 'white';
            svg.querySelectorAll('path').forEach(p => p.style.stroke = '');
        }
    }
}

function toggleSmartWaveFromMain() {
    if (window.SmartPlayer) {
        window.SmartPlayer.toggle();
        // Обновляем UI через небольшую задержку (toggle асинхронный при activate)
        setTimeout(_updateWaveButtonState, 300);
        setTimeout(_updateWaveButtonState, 1500);
    }
}

function updateLastRelease() {

    if (!albumsData || Object.keys(albumsData).length === 0) {
        return;
    }

    // Получаем все ID альбомов
    const albumIds = Object.keys(albumsData);

    // Находим максимальный ID (последний добавленный)
    let maxId = 0;
    let latestAlbumId = null;

    albumIds.forEach(id => {
        const numId = parseInt(id);
        if (numId > maxId) {
            maxId = numId;
            latestAlbumId = id;
        }
    });

    if (!latestAlbumId) {
        // Если не нашли по числовому сравнению, берем первый из списка
        latestAlbumId = albumIds[0];
    }

    const latestAlbum = albumsData[latestAlbumId];
    MusicAwards.mark(document.querySelector('.hero-section'), 'album', latestAlbumId);
    ReleaseThemes.mark(document.querySelector('.hero-section'), latestAlbumId);

    // Обновляем hero секцию
    const heroTitle = document.querySelector('.hero-title');
    const heroArtist = document.querySelector('.hero-artist');
    const heroDate = document.querySelector('.hero-date');
    const heroTracks = document.querySelector('.hero-tracks');
    const heroCover = document.querySelector('.hero-cover-image');
    const heroPlayBtn = document.querySelector('.hero-play-btn');
    const heroInfoBtn = document.querySelector('.hero-info-btn');

    if (heroTitle) heroTitle.textContent = latestAlbum.title || 'VENOM';
    if (heroArtist) heroArtist.textContent = latestAlbum.artist || 'pinkpotato';

    // Форматируем дату если нужно
    let releaseDate = latestAlbum.release_date || '06.05.25';
    if (releaseDate && releaseDate.includes('-')) {
        // Если дата в формате YYYY-MM-DD, преобразуем в ДД.ММ.ГГ
        const dateParts = releaseDate.split('-');
        if (dateParts.length === 3) {
            releaseDate = dateParts[2] + '.' + dateParts[1] + '.' + dateParts[0].slice(-2);
        }
    }
    if (heroDate) heroDate.textContent = releaseDate;

    const trackCount = latestAlbum.tracks ? latestAlbum.tracks.length : '8';
    if (heroTracks) heroTracks.textContent = `${trackCount} треков`;

    if (heroCover) {
        if (latestAlbum.cover) {
            heroCover.style.backgroundImage = `url('${latestAlbum.cover}')`;
        } else {
            heroCover.style.backgroundImage = "url('images/arts/venom.png')";
        }
    }

    // Обновляем обработчики кнопок
    if (heroPlayBtn) {
        heroPlayBtn.onclick = (e) => {
            e.preventDefault();
            playLatestRelease(latestAlbumId);
        };
    }

    if (heroInfoBtn) {
        heroInfoBtn.onclick = (e) => {
            e.preventDefault();
            showAlbumDetail(latestAlbumId);
        };
    }

}
function updateMiniPlayer() {
    const miniNowPlaying = document.getElementById('mini-now-playing');
    if (!miniNowPlaying) return;

    if (currentTrackData && !audioPlayer.paused) {
        miniNowPlaying.textContent = `${currentTrackData.trackTitle} - ${currentTrackData.artist}`;
        animateEqualizer(true);
    } else {
        miniNowPlaying.textContent = 'Выберите трек';
        animateEqualizer(false);
    }
}
async function loadTop5Songs() {

    const container = document.getElementById('top5-songs-container');
    if (!container) return;

    container.innerHTML = '<div class="loading">Загрузка...</div>';

    try {
        const topResult = await apiGetTopTracks(0, 5);
        const tracks = Array.isArray(topResult) ? topResult : (topResult.data || []);

        if (!tracks || tracks.length === 0) {
            container.innerHTML = '<div class="no-data">Нет треков с рейтингом</div>';
            return;
        }

        const tracksWithCovers = tracks.map(track => {
            const albumInfo = findAlbumByTrack(track.audio);
            return {
                ...track,
                cover: track.cover || (albumInfo ? albumInfo.album.cover : 'images/logo.png')
            };
        });

        displayTop5Songs(tracksWithCovers);

        // Наполняем глобальный topTracks чтобы плеер знал контекст при next/prev
        if (typeof topTracks !== 'undefined' && topTracks.length === 0) {
            topTracks = tracksWithCovers;
        }

    } catch (error) {
        container.innerHTML = '<div class="error-message">Ошибка загрузки</div>';
    }
}

async function loadTop5Albums() {
    const container = document.getElementById('top5-albums-container');
    if (!container) return;

    // Если albumsData ещё не загружена — подписываемся и повторим после загрузки
    const albumsReady = typeof albumsData !== 'undefined' && albumsData && Object.keys(albumsData).length > 0;
    if (!albumsReady) {
        container.innerHTML = '<div class="loading">Загрузка...</div>';
        if (typeof EventBus !== 'undefined') {
            EventBus.once('albums:loaded', () => loadTop5Albums());
        }
        return;
    }

    container.innerHTML = '<div class="loading">Загрузка...</div>';

    try {
        const [albumRatings, ratedTracks] = await Promise.all([
            apiGetAlbumRatings(),
            (typeof loadAlbumDetailRanks === 'function')
                ? loadAlbumDetailRanks()
                : Promise.resolve([])
        ]);

        if (!albumRatings || albumRatings.length === 0) {
            container.innerHTML = '<div class="no-data">Нет альбомов с рейтингом</div>';
            return;
        }

        // Та же сортировка (полная точность, без округления), что и на странице релизов
        const albumsSorted = [...albumRatings].sort((a, b) =>
            (parseFloat(b.averageRating) || 0) - (parseFloat(a.averageRating) || 0)
        );

        // Оставляем только настоящие альбомы (4+ трека) — синглы и EP сюда не входят
        const albums = albumsSorted.filter(album => {
            const fullAlbum = albumsData && albumsData[album.id];
            const trackCount = fullAlbum && fullAlbum.tracks ? fullAlbum.tracks.length : 0;
            return trackCount >= 4;
        });

        const ratedTrackIds = new Set();
        ratedTracks.forEach(t => {
            if (t && t.id != null) ratedTrackIds.add(String(t.id));
        });

        let filtered = albums;
        if (ratedTrackIds.size > 0 && typeof albumsData !== 'undefined' && albumsData) {
            filtered = albums.filter(album => {
                const fullAlbum = albumsData[album.id];
                if (!fullAlbum || !fullAlbum.tracks || !fullAlbum.tracks.length) return false;
                const total = fullAlbum.tracks.length;
                const rated = fullAlbum.tracks.filter(t =>
                    t.id != null && ratedTrackIds.has(String(t.id))
                ).length;
                return (rated / total) >= 0.5;
            });
        }

        if (filtered.length === 0) {
            container.innerHTML = '<div class="no-data">Пока недостаточно оценок</div>';
            return;
        }

        const top5 = filtered.slice(0, 5);

        const albumsWithCovers = top5.map(album => {
            const fullAlbumData = albumsData && albumsData[album.id];
            return {
                ...album,
                cover: fullAlbumData ? fullAlbumData.cover : 'images/logo.png'
            };
        });

        displayTop5Albums(albumsWithCovers);

    } catch (error) {
        console.error('[TOP5] ошибка:', error);
        container.innerHTML = '<div class="error-message">Ошибка загрузки</div>';
    }
}

async function loadTop5Users() {

    const container = document.getElementById('top5-users-container');
    if (!container) return;

    container.innerHTML = '<div class="loading">Загрузка...</div>';

    try {
        const users = await apiGetUsers();

        const usersWithActivity = users.filter(user =>
            (user.songs_count && user.songs_count > 0) || (user.avg_rating && user.avg_rating > 0)
        );

        if (usersWithActivity.length === 0) {
            container.innerHTML = '<div class="no-data">Нет активных пользователей</div>';
            return;
        }

        displayTop5Users(usersWithActivity);

    } catch (error) {
        container.innerHTML = '<div class="error-message">Ошибка загрузки</div>';
    }
}
function displayTop5Songs(tracks) {
    const container = document.getElementById('top5-songs-container');
    if (!container) return;

    // ПОЛНОСТЬЮ очищаем контейнер
    container.innerHTML = '';

    if (!tracks || tracks.length === 0) {
        container.innerHTML = '<div class="no-data">Нет данных</div>';
        return;
    }

    tracks.slice(0, 5).forEach((track, index) => {
        const rating = track.rating || 0;
        const ratingClass = getRatingClass(rating);

        // Определяем класс для позиции
        let positionClass = '';
        if (index === 0) positionClass = 'position-1';
        else if (index === 1) positionClass = 'position-2';
        else if (index === 2) positionClass = 'position-3';

        const trackElement = document.createElement('div');
        trackElement.className = `chart-item ${positionClass}`;
        trackElement.setAttribute('data-track-id', track.id);
        MusicAwards.mark(trackElement, 'track', track.id);
        trackElement.innerHTML = `
            <div class="item-number ${ratingClass}">${index + 1}</div>
            <div class="item-cover" style="background-image: url('${track.cover || 'images/logo.png'}')"></div>
            <div class="item-info">
                <div class="item-title ${ratingClass}">${track.title || 'Без названия'}</div>
                <div class="item-artist">${track.artist || 'Неизвестный исполнитель'}</div>
            </div>
            <div class="item-rating ${ratingClass}">${rating.toFixed(1)}</div>
        `;

        trackElement.addEventListener('click', () => playTrackFromRating(track));
        trackElement.style.position = 'relative';
        if (typeof attachTrackMenuButton === 'function') {
            attachTrackMenuButton(trackElement, track, { play: () => playTrackFromRating(track) });
        }
        container.appendChild(trackElement);
    });
}
function displayTop5Albums(albums) {
    const container = document.getElementById('top5-albums-container');
    if (!container) return;

    container.innerHTML = '';

    if (!albums || albums.length === 0) {
        container.innerHTML = '<div class="no-data">Нет данных</div>';
        return;
    }

    albums.forEach((album, index) => {
        const rating = album.averageRating || 0;
        const ratingClass = getRatingClass(rating);

        // Определяем класс для позиции (1-е, 2-е, 3-е место)
        let positionClass = '';
        if (index === 0) positionClass = 'position-1';
        else if (index === 1) positionClass = 'position-2';
        else if (index === 2) positionClass = 'position-3';

        const albumElement = document.createElement('div');
        albumElement.className = `chart-item ${positionClass}`;
        MusicAwards.mark(albumElement, 'album', album.id);
        ReleaseThemes.mark(albumElement, album.id);
        albumElement.setAttribute('data-album-id', album.id); // Добавляем data-атрибут

        albumElement.innerHTML = `
            <div class="item-number ${ratingClass}">${index + 1}</div>
            <div class="item-cover" style="background-image: url('${album.cover || 'images/logo.png'}')"></div>
            <div class="item-info">
                <div class="item-title ${ratingClass}">${album.title || 'Без названия'}</div>
                <div class="item-artist">${album.artist || 'Неизвестный исполнитель'}</div>
            </div>
            <div class="item-rating ${ratingClass}">${rating.toFixed(1)}</div>
        `;

        // Добавляем обработчик клика для открытия альбома
        albumElement.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();

            const albumId = this.getAttribute('data-album-id');

            if (albumId) {
                // Убеждаемся, что альбом существует в albumsData
                if (albumsData && albumsData[albumId]) {
                    showAlbumDetail(albumId);
                } else {
                    // Пробуем загрузить альбом по ID
                    loadAlbumById(albumId);
                }
            }
        });

        container.appendChild(albumElement);
    });
}
function displayTop5Users(users) {
    const container = document.getElementById('top5-users-container');
    if (!container) return;

    // ПОЛНОСТЬЮ очищаем контейнер
    container.innerHTML = '';

    if (!users || users.length === 0) {
        container.innerHTML = '<div class="no-data">Нет данных</div>';
        return;
    }

    // Функция расчета коэффициента в зависимости от количества треков
    function calculateUserMultiplier(trackCount) {
        // Динамический коэффициент: старт 0.4, +0.01 за каждый трек, максимум 1
        const multiplier = 0.4 + 0.01 * trackCount;
        return Math.min(1, multiplier);
    }

    // Функция расчета финального рейтинга
    function calculateFinalRating(user) {
        const trackCount = user.songs_count || 0;
        const avgRating = user.avg_rating || 0;
        const multiplier = calculateUserMultiplier(trackCount);
        return avgRating * multiplier;
    }

    // Сортируем пользователей по финальному рейтингу (с учетом коэффициента)
    const sortedUsers = [...users].sort((a, b) => {
        const ratingA = calculateFinalRating(a);
        const ratingB = calculateFinalRating(b);
        return ratingB - ratingA; // по убыванию
    });

    // Берем только первых 5
    const top5 = sortedUsers.slice(0, 5);

    top5.forEach((user, index) => {
        const trackCount = user.songs_count || 0;
        const avgRating = user.avg_rating || 0;
        const multiplier = calculateUserMultiplier(trackCount);
        const finalRating = avgRating * multiplier;

        const ratingClass = getRatingClass(finalRating);

        // Определяем класс для позиции
        let positionClass = '';
        if (index === 0) positionClass = 'position-1';
        else if (index === 1) positionClass = 'position-2';
        else if (index === 2) positionClass = 'position-3';

        // Добавляем информацию о коэффициенте в tooltip
        const multiplierPercent = Math.round(multiplier * 100);
        const tooltipText = `${user.username}: ${avgRating.toFixed(1)} × ${multiplierPercent}% = ${finalRating.toFixed(1)}`;

        // Кастомные рамка аватара и фон карточки (как на странице пользователей)
        const frameClass = user.equipped_frame ? ` avatar-frame-${user.equipped_frame}` : '';
        const bgClass = (user.equipped_artist_bg ? ` artist-bg-${user.equipped_artist_bg}` : '');

        const userElement = document.createElement('div');
        userElement.className = `chart-item ${positionClass}${bgClass}`;
        userElement.setAttribute('data-user-id', user.id);
        userElement.setAttribute('title', tooltipText); // всплывающая подсказка

        const isLuckySpark = user.equipped_artist_bg === 'lucky_spark';
        userElement.innerHTML = `
            ${user.equipped_artist_bg === 'blockblast_legend' && window.buildBlockBlastRainMarkup ? window.buildBlockBlastRainMarkup() : ''}
            <div class="item-number ${ratingClass}">${index + 1}</div>
            ${isLuckySpark
                ? (typeof buildLuckySlotHTML === 'function' ? buildLuckySlotHTML(user.avatar, 24, 45, false, frameClass) : `<div class="item-avatar-wrapper${frameClass}"><div class="item-avatar" style="background-image: url('${user.avatar || 'images/default-avatar.png'}')"></div></div>`)
                : `<div class="item-avatar-wrapper${frameClass}">
                <div class="item-avatar" style="background-image: url('${user.avatar || 'images/default-avatar.png'}')"></div>
            </div>`}
            <div class="item-info">
                <div class="item-title ${ratingClass}${typeof nickColorClasses === 'function' ? nickColorClasses(user.equipped_nick_color) : ''}">${user.username}</div>
            </div>
            <div class="item-rating ${ratingClass}">${finalRating.toFixed(1)}</div>
        `;

        userElement.addEventListener('click', () => openUserProfile(user.id));
        container.appendChild(userElement);
    });

}
// ─── ПОСЛЕДНИЕ ОЦЕНКИ (все пользователи) ─────────────────────
async function loadRecentRatings() {
    const container = document.getElementById('recent-ratings-container');
    if (!container) return;

    try {
        const ratings = await apiGetRecentRatings(20);
        displayRecentRatings(ratings);
    } catch (error) {
        container.innerHTML = '<div class="no-data">Не удалось загрузить последние оценки</div>';
    }
}

function displayRecentRatings(ratings) {
    const container = document.getElementById('recent-ratings-container');
    if (!container) return;

    container.innerHTML = '';

    if (!ratings || ratings.length === 0) {
        container.innerHTML = '<div class="no-data">Пока никто ничего не оценил</div>';
        return;
    }

    // Очередь плеера для этого блока: треки в порядке списка, без повторов
    // (один трек могли оценить несколько человек).
    const queue = [];
    const seenTrackIds = new Set();
    ratings.forEach(item => {
        const t = item.track;
        if (!t || !t.audio || seenTrackIds.has(String(t.id))) return;
        seenTrackIds.add(String(t.id));
        queue.push({
            id: t.id,
            audio: t.audio,
            title: t.title,
            artist: t.artist,
            cover: t.cover,
            duration: t.duration,
            rating: item.rating
        });
    });

    ratings.forEach(item => {
        const ratingClass = getRatingClass(item.rating);

        const row = document.createElement('div');
        row.className = 'rr-row';
        MusicAwards.mark(row, 'track', item.track.id);

        row.innerHTML = `
            <div class="rr-user" data-user-id="${item.user.id}">
                <div class="rr-avatar" style="background-image: url('${item.user.avatar}')"></div>
                <div class="rr-username">${item.user.username}</div>
            </div>
            <div class="rr-track">
                <div class="rr-cover" style="background-image: url('${item.track.cover}')"></div>
                <div class="rr-track-info">
                    <div class="rr-track-title">${item.track.title || 'Без названия'}</div>
                    <div class="rr-track-artist">${item.track.artist || 'Неизвестный исполнитель'}</div>
                </div>
            </div>
            <div class="rr-rating ${ratingClass}">${
                (item.old_rating !== null && item.old_rating !== undefined)
                    ? `<span class="rr-rating-old">${item.old_rating.toFixed(1)}</span><span class="rr-rating-arrow">&#8594;</span><span class="rr-rating-new">${item.rating.toFixed(1)}</span>`
                    : item.rating.toFixed(1)
            }</div>
        `;

        row.querySelector('.rr-user').addEventListener('click', (e) => {
            e.stopPropagation();
            openUserProfile(item.user.id);
        });

        row.querySelector('.rr-track').addEventListener('click', () => {
            // Играем в контексте «последних оценок»: дальше пойдут следующие
            // треки из этого списка, а не топ рейтинга
            const idx = queue.findIndex(t => String(t.id) === String(item.track.id));
            if (idx !== -1 && typeof window.playTrackFromRecentRatings === 'function') {
                window.recentRatingsTrackList = queue.slice();
                window.playTrackFromRecentRatings(queue[idx], idx);
                return;
            }
            playTrackFromRating({
                id: item.track.id,
                audio: item.track.audio,
                title: item.track.title,
                artist: item.track.artist,
                cover: item.track.cover,
                duration: item.track.duration,
                rating: item.rating
            });
        });

        container.appendChild(row);
    });
}

// ─── ПОСЛЕДНИЕ ДОСТИЖЕНИЯ (все пользователи) ─────────────────
const recentFeed = { viewer: null, latest: null, request: 0, pending: false };

async function loadRecentAchievements(background = false) {
    const container = document.getElementById('recent-achievements-container');
    if (!container || (background && recentFeed.pending)) return;

    const viewer = getCurrentUser()?.id || 0;
    const request = ++recentFeed.request;
    recentFeed.pending = true;
    if (viewer !== recentFeed.viewer) {
        container.replaceChildren();
        recentFeed.viewer = viewer;
        recentFeed.latest = null;
    }
    try {
        const achievements = await apiGetRecentAchievements(10, background ? recentFeed.latest : null);
        if (request !== recentFeed.request || viewer !== (getCurrentUser()?.id || 0) || !achievements) return;
        displayRecentAchievements(achievements);
        recentFeed.latest = achievements[0]?.id ?? 0;
    } catch (error) {
        if (request === recentFeed.request && recentFeed.latest === null) {
            container.innerHTML = '<div class="no-data">Не удалось загрузить последние достижения</div>';
        }
    } finally {
        if (request === recentFeed.request) recentFeed.pending = false;
    }
}

function refreshVisibleAchievements(event) {
    if (!document.hidden && _isPageVisible('main-page')) {
        loadRecentAchievements(event?.type !== 'achievement:received');
    }
}

document.addEventListener('achievement:received', refreshVisibleAchievements);
document.addEventListener('visibilitychange', refreshVisibleAchievements);
setInterval(refreshVisibleAchievements, 3000);

function displayRecentAchievements(achievements) {
    const container = document.getElementById('recent-achievements-container');
    if (!container) return;

    container.innerHTML = '';

    if (!achievements || achievements.length === 0) {
        container.innerHTML = '<div class="no-data">Пока никто не получил достижений</div>';
        return;
    }

    achievements.forEach(ach => {
        const card = document.createElement('div');
        card.className = `ra-card ${ach.rarity}`;

        let dateStr = '';
        if (ach.earned_at) {
            const d = new Date(ach.earned_at);
            dateStr = d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
        }

        card.innerHTML = `
            <div class="ra-user" data-user-id="${ach.user.id}">
                <div class="ra-avatar" style="background-image: url('${ach.user.avatar}')"></div>
                <div class="ra-username">${ach.user.username}</div>
            </div>
            <div class="ra-main">
                <div class="ra-icon">${metalAchievementIcon(ach.icon, ach.rarity)}</div>
                <div class="ra-body">
                    <div class="ra-rarity">${ { bronze:'Bronze', silver:'Silver', gold:'Gold', legendary:'Legendary', secret:'Secret' }[ach.rarity] || '' }</div>
                    <div class="ra-name">${ach.name}</div>
                    <div class="ra-desc">${ach.desc}</div>
                    ${dateStr ? `<div class="ra-date">${dateStr}</div>` : ''}
                </div>
            </div>
        `;

        card.querySelector('.ra-user').addEventListener('click', (e) => {
            e.stopPropagation();
            openUserProfile(ach.user.id);
        });

        container.appendChild(card);
    });
}

/* ============================================================
   Игры на главной странице
   ============================================================ */

// Помечаем карточки игр замком, если пользователь не авторизован
function updateMainGamesSection() {
    const loggedIn = typeof getCurrentUser === 'function' && !!getCurrentUser();
    document.querySelectorAll('#home-games-section .home-game-card').forEach(card => {
        card.classList.toggle('is-locked', !loggedIn);
    });
}

// Переход на страницу игр. Игры доступны только авторизованным.
function openGamesFromMain() {
    if (typeof getCurrentUser === 'function' && !getCurrentUser()) {
        navigateTo('login');
        return;
    }
    navigateTo('minigames');
    if (typeof setActiveNav === 'function') setActiveNav('minigames');
}

// initMinigamesPage() сбрасывает экран на выбор игры, поэтому открываем
// выбранную на главной игру после него. При отложенной загрузке games.js
// обёртка устанавливается повторно сразу после загрузки модуля.
function setupMinigamesMainPageHook() {
    if (window._mgInitWrappedForMain || typeof window.initMinigamesPage !== 'function') return;
    window._mgInitWrappedForMain = true;
    const originalInit = window.initMinigamesPage;
    window.initMinigamesPage = function () {
        const result = originalInit.apply(this, arguments);
        const pending = window._pendingMainGame;
        window._pendingMainGame = null;
        if (pending && typeof window.mgSelectGame === 'function') {
            const select = document.getElementById('mg-game-select');
            // Если пришли в активную партию (mgJoinGame) — её не перебиваем
            if (select && select.style.display !== 'none') window.mgSelectGame(pending);
        }
        return result;
    };
}

// Переход сразу в выбранную игру (chess, guess, rateGuess, minesweeper, match3, blockblast)
function openGameFromMain(game) {
    if (typeof getCurrentUser === 'function' && !getCurrentUser()) {
        navigateTo('login');
        return;
    }

    window._pendingMainGame = game;
    setupMinigamesMainPageHook();
    navigateTo('minigames');
    if (typeof setActiveNav === 'function') setActiveNav('minigames');
}

document.addEventListener('DOMContentLoaded', updateMainGamesSection);


/* ============================================================
   Окно «О сайте»
   ============================================================ */
function openSiteInfo() {
    if (document.getElementById('site-info-overlay')) return;

    const items = [
        ['РЕЛИЗЫ', 'Релизы артистов сайта. слушай, ищи нужные, сортируй по дате, рейтингу и прослушиваниям.'],
        ['РЕЙТИНГ', 'Пользователи оценивают треки, а из оценок складываются топы треков, альбомов и артистов.'],
        ['УМНАЯ ВОЛНА', 'Плеер, который подстраивается под твой вкус: учитывает лайки, дизлайки и то, что ты пропускаешь.'],
        ['ПЛЕЙЛИСТЫ', 'Собирай свои подборки и делись ими с другими пользователями.'],
        ['ИГРЫ', 'Шахматы, Сапёр, «Угадай трек» и т.д.. Есть рекорды сайта и дуэли с другими артистами.'],
        ['МОНЕТКИ И МАГАЗИН', 'Монетки дают за ежедневный бонус и победы в играх. В магазине их тратят на рамки аватара, фоны карточек и темы оформления.'],
        ['НАГРАДЫ И ДОСТИЖЕНИЯ', 'Достижения за активность: от обычных до секретных и легендарных, а также ежегодные награды лучшим исполнителям и трекам'],
        ['ЧАТ', 'Общайся с другими артистами.'],
        ['СТРАНИЦА С АРТИСТАМИ', 'Находи любимых артистов и смотри их статистику.'],
        ['ПРОФИЛЬ', 'Следи за своей статистикой, выпускай свои треки']
    ];

    const overlay = document.createElement('div');
    overlay.id = 'site-info-overlay';
    overlay.className = 'site-info-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'site-info-title');
    overlay.innerHTML = `
        <div class="site-info-modal">
            <button type="button" class="site-info-close" aria-label="Закрыть">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
            <h2 class="site-info-title gradient-text" id="site-info-title">G-SKY MUSIC</h2>
            <p class="site-info-lead">
                Музыкальная платформа сообщества: здесь выходят релизы артистов,
                а слушатели оценивают треки, собирают плейлисты и соревнуются в мини-играх.
            </p>
            <div class="site-info-grid">
                ${items.map(([t, d]) => `<div class="site-info-item"><b>${t}</b><span>${d}</span></div>`).join('')}
            </div>
            <p class="site-info-foot">
                Есть идея, как сделать сайт лучше? Нажми на лампочку в верхнем меню
                (после входа) и отправь предложение.
            </p>
        </div>`;

    const close = () => {
        document.removeEventListener('keydown', onKey);
        overlay.classList.remove('open');
        setTimeout(() => overlay.remove(), 200);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };

    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.site-info-close').addEventListener('click', close);
    document.addEventListener('keydown', onKey);

    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('open'));
}
