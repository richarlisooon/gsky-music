(()=>{
// При запуске следующего сезона включить здесь и обновить версию boot.js в обоих HTML.
const recapEnabled = false;
if (document.currentScript?.hasAttribute('data-recap-page')) {
    if (recapEnabled) import('./app.js?v=26-4');
    else if (window.parent !== window) {
        window.parent.postMessage({year:2026,type:'exit'},location.origin);
    } else location.replace('../#main');
    return;
}
if(document.getElementById("gsky26button"))return;let b=document.querySelector(".navbar-actions");if(!b)return;let i=document.createElement("button");i.id="gsky26button",i.type="button",i.title="\u0420\u0430\u0441\u043F\u0430\u043A\u043E\u0432\u043A\u0430",i.setAttribute("aria-label",i.title),i.innerHTML='<svg viewBox="0 0 42 42" width="31" height="31" aria-hidden="true"><path fill="currentColor" d="M22 1Q23 19 41 21Q23 23 22 41Q19 23 2 21Q19 18 22 1"/><path fill="#fff" d="M34 1Q34 7 41 8Q34 9 34 15Q33 9 27 8Q33 7 34 1"/></svg>';let y=matchMedia("(max-width:768px)"),x=document.querySelector("#home-header"),w=()=>y.matches&&x?x.append(i):b.prepend(i);if(recapEnabled){w();y.addEventListener?.("change",w);}let S=document.createElement("style");S.textContent=`
 #gsky26button{border:0;display:inline-flex!important;align-items:center;justify-content:center;cursor:pointer;background:transparent;color:var(--accent-primary,#50ffc7);padding:0 3px;gap:3px;flex-shrink:0;height:40px;line-height:1;position:relative}
 #gsky26button span{font:bold 12px Arial;letter-spacing:-.25px}
 #gsky26button svg{display:block;filter:drop-shadow(0 0 6px currentColor);animation:g26shine 2.4s ease-in-out infinite alternate}
 @keyframes g26shine{from{transform:rotate(-14deg) scale(.87)}to{transform:rotate(15deg) scale(1.05);filter:drop-shadow(0 0 9px currentColor) brightness(1.3)}}
 @media(min-width:769px){
 .navbar[data-fit] #gsky26button span{display:none}
 .navbar[data-fit] #gsky26button{width:32px;padding:0}
 .navbar[data-fit] .navbar-logo{margin-right:12px}
 .navbar[data-fit] .navbar-links .nav-link{padding-inline:7px;letter-spacing:1px;white-space:nowrap;flex-shrink:0}
 .navbar[data-fit="2"] .navbar-logo-text,.navbar[data-fit="3"] .navbar-logo-text{display:none}
 .navbar[data-fit="3"] .navbar-links .nav-link span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 }
 @media(max-width:768px){
 #home-header #gsky26button{flex:0 0 56px;height:56px;flex-direction:column;gap:0;margin-right:auto;border-radius:20px;box-shadow:0 0 20px var(--accent-20),inset 0 0 0 1px var(--accent-30);background:var(--bg-secondary)}
 #home-header #gsky26button svg{width:30px;height:30px}
 #home-header #gsky26button span{font:800 12px var(--font-primary);letter-spacing:.6px}
  #home-header:has(#gsky26button) .home-header-body{padding-right:10px}
 }
 @media(prefers-reduced-motion:reduce){#gsky26button svg{animation:none}}
 .navbar .navbar-logo-img{background-image:url('/year26/icons/g-sky.svg')!important;filter:none!important}
 #gsky26frame{position:fixed;inset:0;display:block;width:100%;height:100%;height:100dvh;border:0;z-index:2147483646;background:transparent;backdrop-filter:blur(11px);-webkit-backdrop-filter:blur(11px)}
 html:has(body.gsky-year-open),body.gsky-year-open{overflow:hidden!important}`,document.head.append(S);let a=b.closest(".navbar"),g=a?.querySelector(".navbar-links"),v=a?.querySelector(".navbar-right");if(g&&v){let e=function(){if(!y.matches){delete a.dataset.fit;for(let n=1;n<=3&&!(a.scrollWidth<=a.clientWidth&&v.getBoundingClientRect().right<=a.getBoundingClientRect().right-10&&g.scrollWidth<=g.clientWidth+1);n++)a.dataset.fit=String(n)}};for(let n of g.children)!n.title&&n.dataset.label&&(n.title=n.dataset.label);let t=new ResizeObserver(e);t.observe(a),t.observe(v),new MutationObserver(e).observe(g,{subtree:!0,attributes:!0,attributeFilter:["style"]}),document.fonts.ready.then(e),e()}
if (!recapEnabled) return;
let r,s,p=!1,o=0,c,E,d=0,l=()=>{try{return Number(JSON.parse(localStorage.getItem("currentUser"))?.id)||0}catch{return 0}},L=e=>{try{return!!sessionStorage.getItem("yr26.dismiss."+e)}catch{return!1}};function h(e){if(r){if(e==="exit"||e==="finish")try{sessionStorage.setItem("yr26.dismiss."+o,"yes")}catch{}r.remove(),r=null,document.body.classList.remove("gsky-year-open"),E?.focus?.({preventScroll:!0}),s&&e!=="switch"&&s.audio.currentSrc===s.url&&s.audio.paused&&s.audio.play().catch(()=>{}),s=null}}function T(){r||(o=l(),E=document.activeElement,r=document.createElement("iframe"),r.id="gsky26frame",r.title=i.title,r.allow="autoplay",r.src="/year26/index.html?v=26-4",document.body.append(r),document.body.classList.add("gsky-year-open"),r.focus())}async function q(e=!1){let t=l();if(!t||r||!e&&(o===t||L(t))||document.querySelector('#login-page:not([style*="display: none"])')?.offsetWidth&&!e)return;o=t;let n=++d;try{let u=await fetch("/year26/api.php?op=status",{headers:{"X-Gsky-Recap":"2026","X-Gsky-Account":String(t)},cache:"no-store"});if(!u.ok&&u.status!==401)return;let m=await u.json();if(l()!==t||r||n!==d)return;(p||!m.done&&!L(t))&&(p=!1,T())}catch{}}let f=(e=!1)=>{clearTimeout(c),c=setTimeout(()=>q(e),e?120:1800)};i.onclick=()=>{clearTimeout(c),d++,p=!1,T()},window.addEventListener("message",e=>{if(!r||e.source!==r.contentWindow||e.origin!==location.origin||e.data?.year!==2026)return;let t=e.data.type;if(t==="play"){let n=document.getElementById("audioPlayer");n&&!n.paused&&(s={audio:n,url:n.currentSrc},n.pause())}else t==="login"?(h("login"),p=!0,o=0,d++,clearTimeout(c),typeof navigateTo=="function"?navigateTo("login"):document.getElementById("login-link")?.click()):(t==="exit"||t==="finish")&&h(t)});let I="gsky26.auth-at";document.addEventListener("userLoggedOut",()=>{h("switch"),o=0,d++,clearTimeout(c);try{sessionStorage.removeItem(I)}catch{}}),document.addEventListener("userLoggedIn",()=>f());function Q(e,t){if(!e||!t||t.disabled)return;clearTimeout(c),d++;let n,u=!1,m=new MutationObserver(()=>{if(t.disabled){u=!0;return}if(!u)return;m.disconnect(),clearTimeout(n);let k=l();if(!k)return;let C=0,W=()=>{if(!(l()!==k||r)){if(e.offsetWidth&&e.offsetHeight){++C<30&&setTimeout(W,100);return}try{sessionStorage.setItem(I,JSON.stringify({id:k,at:Date.now()}))}catch{}f(!0)}};W()});m.observe(t,{attributes:!0,attributeFilter:["disabled"]}),n=setTimeout(()=>m.disconnect(),9e4)}function B(e){let t=e.target.closest("#login-btn,#register-btn");t&&Q(t.closest("#login-page,#register-page"),t)}document.addEventListener("click",B,!0),document.addEventListener("keydown",e=>{if(e.key!=="Enter"||e.target.tagName!=="INPUT")return;let t=e.target.closest("#login-page,#register-page");t&&Q(t,t.querySelector("#login-btn,#register-btn"))},!0),window.addEventListener("storage",e=>{e.key==="currentUser"&&l()!==o&&(h("switch"),o=0,d++,p=!1,f())}),document.readyState==="complete"?f():window.addEventListener("load",()=>f(),{once:!0})})();
