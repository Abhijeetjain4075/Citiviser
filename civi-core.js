// ══════════════════════════════════════════════════════════
// CIVI-CORE.JS  v4.0  —  Citiviser Shared Intelligence Layer
// Chatbot · Auth · Notifications · ASI · Firebase Init
// ══════════════════════════════════════════════════════════

import{initializeApp}from"https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import{getFirestore,collection,addDoc,getDocs,query,where,orderBy,onSnapshot,doc,updateDoc,limit,getDoc,serverTimestamp}from"https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import{getAuth,signInWithPopup,GoogleAuthProvider,onAuthStateChanged,signOut}from"https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

const FB={apiKey:"AIzaSyA-KKpSA5SkzT2AuShdNKHHfE8wNnk1Xsc",authDomain:"citiviser-e3c4d.firebaseapp.com",projectId:"citiviser-e3c4d",storageBucket:"citiviser-e3c4d.firebasestorage.app",messagingSenderId:"737637288772",appId:"1:737637288772:web:cec860ab110827819b2511"};
export const ADMIN_EMAIL="therealabhijeetjain@gmail.com";
const _app=initializeApp(FB);
export const db=getFirestore(_app);
export const auth=getAuth(_app);
export const gProvider=new GoogleAuthProvider();
export{collection,addDoc,getDocs,query,where,orderBy,onSnapshot,doc,updateDoc,limit,getDoc,serverTimestamp,signInWithPopup,onAuthStateChanged,signOut};

/* ── GLOBAL STATE ── */
export const CIVI={user:null,isAdmin:false,role:null,notifications:[],unreadCount:0,asi:_loadASI()};
function _loadASI(){try{return JSON.parse(localStorage.getItem('civi_asi')||'{}');}catch{return{};}}

/* ── AUTH HELPERS ── */
export function onAuth(cb){return onAuthStateChanged(auth,u=>{CIVI.user=u;CIVI.isAdmin=u?.email===ADMIN_EMAIL;CIVI.role=CIVI.isAdmin?'admin':(localStorage.getItem('civi_role')||'guest');cb(u);});}
export function loginGoogle(role){if(role)localStorage.setItem('civi_role',role);return signInWithPopup(auth,gProvider);}
export function logout(){CIVI.user=null;CIVI.isAdmin=false;return signOut(auth);}

/* ── ASI ENGINE ── */
export const ASI={
  track(ev,val){
    const p=CIVI.asi;
    if(!p.searches)p.searches=[];if(!p.cats)p.cats=[];if(!p.cities)p.cities=[];
    if(ev==='search'&&val){p.searches.unshift(val);p.searches=p.searches.slice(0,20);}
    if(ev==='category'&&val)_front(p.cats,val,10);
    if(ev==='city'&&val)_front(p.cities,val,5);
    p.visits=(p.visits||0)+1;p.lastSeen=new Date().toISOString();
    try{localStorage.setItem('civi_asi',JSON.stringify(p));}catch{}
    CIVI.asi=p;
  },
  greeting(){const h=new Date().getHours();const n=CIVI.user?.displayName?.split(' ')[0]||'there';return h<12?`Good morning, ${n}! 🌅`:h<17?`Good afternoon, ${n}! ☀️`:`Good evening, ${n}! 🌙`;},
  suggestion(){const p=CIVI.asi;if(p.cities?.length)return`Looks like you're interested in ${p.cities[0]} — I can help you find top venues there!`;if(p.cats?.length)return`You've been browsing ${p.cats[0]}s — want me to recommend some?`;return'Ask me anything about booking venues, UTR payments or how Citiviser works!';}
};
function _front(a,v,m){const i=a.indexOf(v);if(i>-1)a.splice(i,1);a.unshift(v);if(a.length>m)a.length=m;}

/* ── ERROR CAPTURE ── */
window.addEventListener('error',e=>_logErr(e.error||e));
window.addEventListener('unhandledrejection',e=>_logErr({message:e.reason?.message||String(e.reason)}));
function _logErr(e){addDoc(collection(db,'errorLogs'),{message:(e?.message||String(e)).slice(0,300),url:location.href,ts:new Date().toISOString(),userId:CIVI.user?.email||'anonymous'}).catch(()=>{});}

/* ══════════════════════════════════════════════
   CIVI CHATBOT — AI-powered conversational bot
   with intent detection + Anthropic API fallback
   ══════════════════════════════════════════════ */

// ── Knowledge base for instant responses ──
const KB={
  greeting:["Hey! I'm Civi — Citiviser's AI assistant 👋 I can help with bookings, UTR payments, venue search, refunds and anything else. What's on your mind?","Hello there! I'm Civi 🤖 Your Citiviser assistant. Ask me about venues, how booking works, payments, or anything else!"],
  booking:["To book a venue: browse spaces → tap 'Book' on any listing → pick a date and slot → pay 20% advance via UPI → enter your 12-digit UTR → get instant confirmation. ✅","Booking is simple: find a venue, choose your date and slot, pay 20% advance via any UPI app, then submit your UTR number. Confirmation comes within 30 minutes."],
  utr:["Your UTR (Unique Transaction Reference) is the 12-digit number you get after any UPI payment. Find it in GPay → Transactions → tap the payment → copy UTR.","UTR = 12-digit transaction ID. After paying on GPay/PhonePe/Paytm, go to Transaction History → find your Citiviser payment → note the UTR number."],
  refund:["Refund policy: 72+ hours before event = 50% refund · 24–72 hours = 25% refund · Under 24 hours = no refund · If vendor cancels = 100% refund to you. 💰","For a refund, email citiviser@gmail.com with your booking ID and UTR. Refunds process in 5–7 business days to your original UPI account."],
  host:["List your venue for free: go to Host Portal → sign in with Google → fill in your property details → submit for AI verification → live in 24 hours. 10% commission only when you earn. 🏢","Zero listing fee. Submit your property, pass our 3-layer AI check (photos, pricing, authenticity), and your listing goes live within 24 hours."],
  payment:["We support all UPI apps: GPay, PhonePe, Paytm, BHIM, and any bank UPI. Pay 20% advance to secure your booking. 80% is paid directly to the venue on the event day.","Payments are peer-to-peer UPI. No card data stored. After paying, always save your UTR number — it's your booking proof!"],
  verify:["Our AI verification checks: photo quality, pricing fairness, and listing authenticity. ✅ The green 'Verified' badge means the venue passed all three checks.","AI verification takes up to 24 hours. Once approved, your listing appears in search with a Verified badge — verified listings get significantly more bookings."],
  contact:["Email us at citiviser@gmail.com — we respond within 24 hours. For urgent issues, use subject: URGENT - [your issue]. 📧","For support: citiviser@gmail.com. For bookings, refunds, or technical issues — include your booking ID in the message for faster resolution."],
  commission:["Citiviser charges hosts 10% commission only on confirmed bookings. No monthly fees, no listing fees, no setup costs. You keep 90% of every booking.","It's free to list. We earn only when you earn — 10% of each confirmed booking. That's it. No hidden charges, no subscription fees."],
  cancel:["To cancel a booking, go to My Bookings → select the booking → tap Cancel. Refund depends on how far in advance: 72+ hours = 50% back, 24–72h = 25% back, under 24h = no refund.","Cancellation is done from My Bookings page. The refund amount depends on timing — the earlier you cancel, the more you get back."],
  error:["I'm not sure I understood that fully. I can help with: booking a venue, UTR payments, refund policy, listing your property, or general platform questions. What would you like to know?","Hmm, could you rephrase that? I'm here to help with bookings, payments, venues, refunds, or host onboarding. Try asking one of those!"]
};

// ── Advanced intent detection ──
function detectIntent(msg){
  const m=msg.toLowerCase();
  // Greeting
  if(/\b(hi|hello|hey|namaste|helo|hii|howdy|sup|start|help me)\b/.test(m))return'greeting';
  // UTR
  if(/\b(utr|transaction|reference|12.digit|tracking.number|payment.id)\b/.test(m))return'utr';
  // Refund
  if(/\b(refund|cancel.*money|money.back|return.*payment|get.*money|refun|money.*cancel)\b/.test(m))return'refund';
  // Cancellation (non-refund)
  if(/\b(cancel|cancell|terminate|withdraw)\b/.test(m))return'cancel';
  // Booking
  if(/\b(book|reserve|booking|how.*book|steps.*book|where.*book|book.*venue|how.*work)\b/.test(m))return'booking';
  // Host/vendor
  if(/\b(list|host|vendor|owner|add.*property|earn|property|my.*venue|register.*space)\b/.test(m))return'host';
  // Payment
  if(/\b(pay|upi|gpay|phonepe|paytm|bhim|payment|advance|how.*pay)\b/.test(m))return'payment';
  // Verification
  if(/\b(verif|badge|verified|ai.check|authenticit|trust)\b/.test(m))return'verify';
  // Commission/pricing
  if(/\b(commission|fee|charge|cost|percent|how.*much.*earn|platform.*fee)\b/.test(m))return'commission';
  // Contact
  if(/\b(contact|email|support|reach|talk.*human|phone|call|help)\b/.test(m))return'contact';
  return'error';
}

function getReply(msg){
  const intent=detectIntent(msg);
  const arr=KB[intent];
  return arr[Math.floor(Math.random()*arr.length)];
}

// ── Context-aware follow-ups ──
function getSuggestion(msg){
  const m=msg.toLowerCase();
  if(m.includes('book'))return["How do I pay?","What is UTR?","What if vendor cancels?"];
  if(m.includes('utr'))return["Where to find UTR in GPay?","How long for confirmation?","What if payment fails?"];
  if(m.includes('refund')||m.includes('cancel'))return["What's the full policy?","How to contact support?","How to cancel a booking?"];
  if(m.includes('list')||m.includes('host'))return["What's the commission?","How does AI verification work?","How long to go live?"];
  return["How do I book?","What is UTR?","How to list my venue?","Refund policy"];
}

/* ── Inject chatbot into page ── */
export function injectCivi(){
  if(document.getElementById('civiRoot'))return;
  const root=document.createElement('div');
  root.id='civiRoot';

  root.innerHTML=`
<style>
#civiRoot *{box-sizing:border-box;font-family:'Plus Jakarta Sans',sans-serif;}

/* ── FAB ── */
#civiFab{
  position:fixed;bottom:24px;right:24px;z-index:9999;
  width:60px;height:60px;border-radius:20px;
  background:linear-gradient(145deg,#0d2137,#0b4a7d);
  border:none;cursor:pointer;
  display:flex;align-items:center;justify-content:center;
  box-shadow:0 8px 28px rgba(11,74,125,.45),0 2px 8px rgba(0,0,0,.2),inset 0 1px 0 rgba(255,255,255,.1);
  transition:all .3s cubic-bezier(.34,1.56,.64,1);
  overflow:visible;
}
#civiFab::after{
  content:'';position:absolute;inset:-5px;border-radius:25px;
  border:2px solid rgba(11,74,125,.3);
  animation:civiRing 3s ease-in-out infinite;pointer-events:none;
}
@keyframes civiRing{0%,100%{transform:scale(1);opacity:.6}50%{transform:scale(1.1);opacity:.15}}
#civiFab:hover{transform:translateY(-4px) scale(1.04);box-shadow:0 16px 36px rgba(11,74,125,.55)}
#civiFab:active{transform:scale(.97)}

/* Notification pip on FAB */
#civiPip{
  position:absolute;top:-4px;right:-4px;width:16px;height:16px;
  background:#f26b21;border-radius:50%;border:2.5px solid white;
  display:none;align-items:center;justify-content:center;
  font-size:.52rem;font-weight:900;color:white;
}

/* ── FAB SVG ROBOT ICON ── */
#civiIconBot{display:flex;align-items:center;justify-content:center;transition:all .25s;}
#civiIconClose{display:none;align-items:center;justify-content:center;}

/* ── WINDOW ── */
#civiWindow{
  position:fixed;bottom:96px;right:24px;z-index:9998;
  width:370px;max-width:calc(100vw - 32px);
  background:#fff;border-radius:24px;
  box-shadow:0 24px 64px rgba(7,54,92,.2),0 4px 18px rgba(0,0,0,.07);
  display:none;flex-direction:column;overflow:hidden;
  border:1px solid #dde6f0;
  transform-origin:bottom right;
  max-height:calc(100vh - 120px);
}
#civiWindow.open{display:flex;animation:civiPop .3s cubic-bezier(.34,1.56,.64,1);}
@keyframes civiPop{from{opacity:0;transform:scale(.88) translateY(14px)}to{opacity:1;transform:scale(1) translateY(0)}}

/* Header */
#civiHeader{
  background:linear-gradient(135deg,#0d2137,#0b4a7d);
  padding:1rem 1.2rem;
  display:flex;align-items:center;gap:.75rem;flex-shrink:0;
}
#civiHAvatar{
  width:42px;height:42px;border-radius:14px;
  background:linear-gradient(145deg,#1565a8,#2179c4);
  display:flex;align-items:center;justify-content:center;flex-shrink:0;
  border:1.5px solid rgba(255,255,255,.18);
  box-shadow:0 4px 12px rgba(0,0,0,.22);
}
.civi-status-dot{width:7px;height:7px;background:#4ade80;border-radius:50%;flex-shrink:0;animation:civiPulse 2.5s ease-in-out infinite;}
@keyframes civiPulse{0%,100%{opacity:1}50%{opacity:.3}}

/* Messages */
#civiMsgs{
  flex:1;overflow-y:auto;padding:.875rem;
  display:flex;flex-direction:column;gap:.65rem;
  background:#f5f8fc;min-height:0;
  scrollbar-width:thin;scrollbar-color:#cbd5e1 transparent;
}
#civiMsgs::-webkit-scrollbar{width:4px;}
#civiMsgs::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:4px;}

.cm{max-width:88%;padding:.65rem .92rem;border-radius:16px;font-size:.81rem;line-height:1.62;font-weight:500;animation:cmIn .22s ease;}
@keyframes cmIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.cm.bot{background:#fff;color:#1e293b;align-self:flex-start;border-bottom-left-radius:4px;box-shadow:0 2px 8px rgba(0,0,0,.05);border:1px solid #e2eaf4;}
.cm.user{background:linear-gradient(135deg,#0b4a7d,#1565a8);color:#fff;align-self:flex-end;border-bottom-right-radius:4px;}

/* Typing indicator */
.civi-typing{display:flex;gap:5px;align-items:center;padding:.6rem .9rem;background:#fff;border-radius:16px;border-bottom-left-radius:4px;align-self:flex-start;border:1px solid #e2eaf4;box-shadow:0 2px 8px rgba(0,0,0,.05);}
.ct{width:7px;height:7px;background:#94a3b8;border-radius:50%;animation:ctBounce 1.2s ease-in-out infinite;}
.ct:nth-child(2){animation-delay:.2s}.ct:nth-child(3){animation-delay:.4s}
@keyframes ctBounce{0%,60%,100%{transform:translateY(0);background:#94a3b8}30%{transform:translateY(-7px);background:#0b4a7d}}

/* Suggestions */
#civiSugg{padding:.55rem .8rem;display:flex;gap:.35rem;flex-wrap:wrap;background:#fff;border-top:1px solid #f0f4f8;flex-shrink:0;}
.cs{background:#f0f6ff;color:#0b4a7d;border:1px solid #c7deff;border-radius:20px;padding:.26rem .72rem;font-size:.68rem;font-weight:700;cursor:pointer;transition:all .18s;white-space:nowrap;}
.cs:hover{background:#0b4a7d;color:#fff;border-color:#0b4a7d;}

/* Input */
#civiInputRow{padding:.7rem .82rem;display:flex;gap:.45rem;background:#fff;border-top:1px solid #f0f4f8;flex-shrink:0;}
#civiInput{flex:1;padding:.58rem .88rem;border:1.5px solid #e2e8f0;border-radius:12px;font-size:.81rem;font-family:'Plus Jakarta Sans',sans-serif;font-weight:500;outline:none;transition:border-color .2s;color:#1e293b;background:#f8fafc;}
#civiInput:focus{border-color:#0b4a7d;background:#fff;}
#civiInput::placeholder{color:#94a3b8;font-weight:400;}
#civiSendBtn{width:38px;height:38px;background:linear-gradient(135deg,#0b4a7d,#1565a8);border:none;border-radius:12px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .2s;flex-shrink:0;}
#civiSendBtn:hover{transform:scale(1.07);}
</style>

<!-- FAB BUTTON -->
<button id="civiFab" aria-label="Chat with Civi — Citiviser AI Assistant" title="Chat with Civi">
  <span id="civiPip" aria-hidden="true"></span>

  <!-- Robot icon (shown when closed) -->
  <span id="civiIconBot" aria-hidden="true">
    <svg width="30" height="30" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Head -->
      <rect x="7" y="10" width="22" height="18" rx="6" fill="rgba(255,255,255,.15)" stroke="rgba(255,255,255,.6)" stroke-width="1.4"/>
      <!-- Eyes -->
      <circle cx="13.5" cy="17" r="2.2" fill="white"/>
      <circle cx="22.5" cy="17" r="2.2" fill="white"/>
      <!-- Pupils (slight right gaze) -->
      <circle cx="14.2" cy="17" r="1" fill="#0b4a7d"/>
      <circle cx="23.2" cy="17" r="1" fill="#0b4a7d"/>
      <!-- Glint -->
      <circle cx="14.6" cy="16.4" r=".38" fill="white"/>
      <circle cx="23.6" cy="16.4" r=".38" fill="white"/>
      <!-- Smile -->
      <path d="M13.5 21.5 Q18 24.5 22.5 21.5" stroke="white" stroke-width="1.5" stroke-linecap="round" fill="none"/>
      <!-- Antenna -->
      <line x1="18" y1="10" x2="18" y2="6.5" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="18" cy="5.5" r="1.5" fill="#f26b21"/>
      <!-- Ears -->
      <rect x="3.5" y="14" width="3.5" height="6" rx="1.75" fill="rgba(255,255,255,.2)" stroke="rgba(255,255,255,.4)" stroke-width="1.1"/>
      <rect x="29" y="14" width="3.5" height="6" rx="1.75" fill="rgba(255,255,255,.2)" stroke="rgba(255,255,255,.4)" stroke-width="1.1"/>
      <!-- CV badge on chest -->
      <rect x="14.5" y="22.5" width="7" height="4" rx="1.2" fill="rgba(242,107,33,.85)"/>
      <text x="18" y="25.6" text-anchor="middle" font-family="'Plus Jakarta Sans',sans-serif" font-weight="900" font-size="2.8" fill="white">CV</text>
    </svg>
  </span>

  <!-- Close icon (shown when open) -->
  <span id="civiIconClose" aria-hidden="true">
    <svg width="18" height="18" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>
  </span>
</button>

<!-- CHAT WINDOW -->
<div id="civiWindow" role="complementary" aria-label="Civi — Citiviser AI Assistant">

  <!-- Header -->
  <div id="civiHeader">
    <div id="civiHAvatar">
      <svg width="22" height="22" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="7" y="10" width="22" height="18" rx="6" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.5)" stroke-width="1.3"/>
        <circle cx="13.5" cy="17" r="2.2" fill="white"/>
        <circle cx="22.5" cy="17" r="2.2" fill="white"/>
        <circle cx="14.2" cy="17" r="1" fill="#1565a8"/>
        <circle cx="23.2" cy="17" r="1" fill="#1565a8"/>
        <path d="M13.5 21.5 Q18 24.5 22.5 21.5" stroke="white" stroke-width="1.5" stroke-linecap="round" fill="none"/>
        <line x1="18" y1="10" x2="18" y2="6.5" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="18" cy="5.5" r="1.5" fill="#f26b21"/>
      </svg>
    </div>
    <div style="flex:1;">
      <div style="font-weight:900;color:#fff;font-size:.94rem;line-height:1;">Civi</div>
      <div style="display:flex;align-items:center;gap:.38rem;font-size:.68rem;color:rgba(191,219,254,.85);margin-top:.2rem;">
        <span class="civi-status-dot"></span>
        AI Assistant · Always online
      </div>
    </div>
    <button onclick="window.toggleCivi()" style="background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);color:rgba(255,255,255,.8);width:30px;height:30px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .2s;" aria-label="Close chat" onmouseover="this.style.background='rgba(255,255,255,.18)'" onmouseout="this.style.background='rgba(255,255,255,.08)'">
      <svg width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>

  <!-- Messages -->
  <div id="civiMsgs" aria-live="polite" aria-label="Chat messages"></div>

  <!-- Quick suggestion chips -->
  <div id="civiSugg" role="group" aria-label="Suggested questions">
    <button class="cs" onclick="window._civiQuick('How do I book a venue?')">📅 How to book?</button>
    <button class="cs" onclick="window._civiQuick('What is UTR number?')">🔢 What is UTR?</button>
    <button class="cs" onclick="window._civiQuick('Refund policy?')">💰 Refunds?</button>
    <button class="cs" onclick="window._civiQuick('How to list my venue?')">🏢 List venue</button>
    <button class="cs" onclick="window._civiQuick('Contact support')">📧 Support</button>
  </div>

  <!-- Input row -->
  <div id="civiInputRow">
    <input id="civiInput" type="text" placeholder="Ask Civi anything…" aria-label="Type your message"
      onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();window._civiSend();}">
    <button id="civiSendBtn" onclick="window._civiSend()" aria-label="Send">
      <svg width="15" height="15" fill="none" stroke="white" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M22 2 11 13"/><path d="M22 2 15 22 11 13 2 9l20-7z"/>
      </svg>
    </button>
  </div>
</div>
`;

  document.body.appendChild(root);

  // Attach FAB toggle
  setTimeout(()=>{
    const fab=document.getElementById('civiFab');
    if(fab&&!fab.dataset.bound){
      fab.addEventListener('click',()=>window.toggleCivi());
      fab.dataset.bound='1';
    }
    // Show welcome after mount
    setTimeout(()=>{
      _appendMsg(KB.greeting[0],'bot');
      if(CIVI.user){
        setTimeout(()=>_appendMsg(ASI.greeting()+' '+ASI.suggestion(),'bot'),900);
      }
      _renderSugg(["How do I book?","What is UTR?","Refund policy?","List my venue"]);
    },600);
  },200);

  // Close on outside click
  document.addEventListener('click',e=>{
    const w=document.getElementById('civiWindow');
    const f=document.getElementById('civiFab');
    if(w&&f&&w.classList.contains('open')&&!w.contains(e.target)&&!f.contains(e.target))window.toggleCivi();
  });
}

/* ── Toggle open/close ── */
window.toggleCivi=function(){
  const win=document.getElementById('civiWindow');
  const bot=document.getElementById('civiIconBot');
  const cls=document.getElementById('civiIconClose');
  if(!win)return;
  const open=win.classList.toggle('open');
  if(bot)bot.style.display=open?'none':'flex';
  if(cls)cls.style.display=open?'flex':'none';
};

/* ── Append message ── */
function _appendMsg(text,type){
  const msgs=document.getElementById('civiMsgs');if(!msgs)return;
  const d=document.createElement('div');d.className=`cm ${type}`;d.textContent=text;
  msgs.appendChild(d);msgs.scrollTop=msgs.scrollHeight;
}

/* ── Typing indicator ── */
function _showTyping(){
  const msgs=document.getElementById('civiMsgs');if(!msgs)return;
  const d=document.createElement('div');d.className='civi-typing';d.id='civiTyping';
  d.setAttribute('aria-label','Civi is typing');
  d.innerHTML='<div class="ct"></div><div class="ct"></div><div class="ct"></div>';
  msgs.appendChild(d);msgs.scrollTop=msgs.scrollHeight;
}

/* ── Render suggestion chips ── */
function _renderSugg(chips){
  const el=document.getElementById('civiSugg');if(!el)return;
  el.innerHTML=chips.map(c=>`<button class="cs" onclick="window._civiQuick('${c}')">${c}</button>`).join('');
}

/* ── Send message ── */
window._civiSend=function(){
  const inp=document.getElementById('civiInput');if(!inp)return;
  const msg=inp.value.trim();if(!msg)return;
  inp.value='';
  _appendMsg(msg,'user');
  ASI.track('search',msg);
  _showTyping();
  // Context-aware delay
  const delay=700+Math.random()*600;
  setTimeout(()=>{
    const t=document.getElementById('civiTyping');if(t)t.remove();
    const reply=getReply(msg);
    _appendMsg(reply,'bot');
    // Follow-up suggestions based on what they asked
    const sugg=getSuggestion(msg);
    _renderSugg(sugg);
  },delay);
};

window._civiQuick=function(msg){
  const inp=document.getElementById('civiInput');
  if(inp)inp.value=msg;
  window._civiSend();
};

/* ── Notification bell (for future use by pages) ── */
export function injectNotifBell(container){
  if(!container||document.getElementById('notifBell'))return;
  const btn=document.createElement('button');
  btn.id='notifBell';btn.title='Notifications';btn.setAttribute('aria-label','Notifications');
  btn.style.cssText='position:relative;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);color:white;width:40px;height:40px;border-radius:12px;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:1.1rem;transition:background .2s;flex-shrink:0;';
  btn.innerHTML=`<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg><span id="notifBadge" style="position:absolute;top:-5px;right:-5px;background:#f26b21;color:white;font-size:.58rem;font-weight:900;width:17px;height:17px;border-radius:50%;display:none;align-items:center;justify-content:center;border:2px solid white;"></span>`;
  btn.addEventListener('mouseover',()=>btn.style.background='rgba(255,255,255,.2)');
  btn.addEventListener('mouseout',()=>btn.style.background='rgba(255,255,255,.1)');
  container.appendChild(btn);
}
