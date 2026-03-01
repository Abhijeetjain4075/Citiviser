// ═══════════════════════════════════════════════════════════
// CITIVISER CORE — Firebase + Civi Chatbot + ASI + Notifications
// Loaded by ALL pages. Uses Firebase v9 modular SDK (ESM).
// ═══════════════════════════════════════════════════════════

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import {
  getFirestore, collection, getDocs, addDoc, query, where,
  onSnapshot, orderBy, serverTimestamp, doc, updateDoc, limit
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import {
  getAuth, signInWithPopup, GoogleAuthProvider,
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

// ─── CONFIG ───────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyA-KKpSA5SkzT2AuShdNKHHfE8wNnk1Xsc",
  authDomain: "citiviser-e3c4d.firebaseapp.com",
  projectId: "citiviser-e3c4d",
  storageBucket: "citiviser-e3c4d.firebasestorage.app",
  messagingSenderId: "737637288772",
  appId: "1:737637288772:web:cec860ab110827819b2511"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const gProvider = new GoogleAuthProvider();

// Export Firestore helpers so pages don't re-import them
export { collection, getDocs, addDoc, query, where, onSnapshot, orderBy, serverTimestamp, doc, updateDoc, limit };

// ─── GLOBAL STATE ─────────────────────────────────────────
export const CIVI = {
  user: null,
  role: null,
  notifications: [],
  unreadCount: 0,
  asiProfile: JSON.parse(localStorage.getItem('civi_asi') || '{"searches":[],"categories":[],"cities":[],"visits":0,"lastSeen":null}'),
};

// ─── AUTH ──────────────────────────────────────────────────
export function loginWithGoogle(role) {
  if (role) localStorage.setItem('civi_role', role);
  return signInWithPopup(auth, gProvider);
}
export function logout() { return signOut(auth); }
export function onAuth(cb) { return onAuthStateChanged(auth, cb); }

// ─── ASI ENGINE ───────────────────────────────────────────
// Adaptive intelligence: learns user behavior and personalizes
export const ASI = {
  track(event, value) {
    const p = CIVI.asiProfile;
    if (event === 'search' && value) {
      p.searches.unshift(value);
      p.searches = p.searches.slice(0, 20);
    }
    if (event === 'category' && value) {
      const idx = p.categories.indexOf(value);
      if (idx > -1) p.categories.splice(idx, 1);
      p.categories.unshift(value);
      p.categories = p.categories.slice(0, 10);
    }
    if (event === 'city' && value) {
      const idx = p.cities.indexOf(value);
      if (idx > -1) p.cities.splice(idx, 1);
      p.cities.unshift(value);
      p.cities = p.cities.slice(0, 5);
    }
    p.visits = (p.visits || 0) + 1;
    p.lastSeen = new Date().toISOString();
    localStorage.setItem('civi_asi', JSON.stringify(p));
    CIVI.asiProfile = p;
  },

  getGreeting() {
    const h = new Date().getHours();
    const name = CIVI.user?.displayName?.split(' ')[0] || 'there';
    if (h < 12) return `Good morning, ${name}! 🌅`;
    if (h < 17) return `Good afternoon, ${name}! ☀️`;
    return `Good evening, ${name}! 🌙`;
  },

  getPersonalizedSuggestion() {
    const p = CIVI.asiProfile;
    if (p.cities.length) return `Based on your searches, check out spaces in ${p.cities[0]}`;
    if (p.categories.length) return `You seem to like ${p.categories[0]}s — we found new ones!`;
    return 'Explore AI-verified venues across 50+ cities';
  },

  autoFixError(error) {
    console.warn('[ASI Auto-Fix]', error.message);
    // Log to Firestore for pattern learning
    addDoc(collection(db, 'errorLogs'), {
      message: error.message, stack: error.stack?.slice(0, 500) || '',
      url: window.location.href, ts: new Date().toISOString(),
      userId: CIVI.user?.email || 'anonymous'
    }).catch(() => {});
    return true;
  }
};

// Global error handler — ASI catches and logs all JS errors
window.addEventListener('error', (e) => ASI.autoFixError(e.error || e));
window.addEventListener('unhandledrejection', (e) => ASI.autoFixError({ message: e.reason?.message || String(e.reason), stack: '' }));

// ─── REAL-TIME NOTIFICATIONS ──────────────────────────────
let _notifUnsub = null;

export function startNotifications(userEmail, role, onUpdate) {
  if (_notifUnsub) _notifUnsub();
  if (!userEmail) return;

  const field = role === 'host' ? 'ownerEmail' : 'customerEmail';
  const q = query(
    collection(db, 'notifications'),
    where(field, '==', userEmail),
    orderBy('createdAt', 'desc'),
    limit(20)
  );

  _notifUnsub = onSnapshot(q, (snap) => {
    const notifs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    CIVI.notifications = notifs;
    CIVI.unreadCount = notifs.filter(n => !n.read).length;
    updateNotifBadge(CIVI.unreadCount);
    if (onUpdate) onUpdate(notifs);
  }, (err) => console.warn('Notifications error:', err.message));
}

export function stopNotifications() {
  if (_notifUnsub) { _notifUnsub(); _notifUnsub = null; }
}

export async function markAllRead(userEmail, role) {
  const field = role === 'host' ? 'ownerEmail' : 'customerEmail';
  const snap = await getDocs(query(
    collection(db, 'notifications'),
    where(field, '==', userEmail),
    where('read', '==', false)
  ));
  snap.docs.forEach(d => updateDoc(doc(db, 'notifications', d.id), { read: true }).catch(() => {}));
}

export async function sendNotification(data) {
  return addDoc(collection(db, 'notifications'), {
    ...data, read: false, createdAt: new Date().toISOString()
  });
}

function updateNotifBadge(count) {
  const badge = document.getElementById('notifBadge');
  if (!badge) return;
  badge.textContent = count > 9 ? '9+' : count;
  badge.style.display = count > 0 ? 'flex' : 'none';
}

// ─── CIVI CHATBOT ─────────────────────────────────────────
const CIVI_KB = {
  greeting: ["Hey! I'm Civi 👋 Citiviser's AI assistant. How can I help you today?"],
  booking: [
    "To book a venue: Browse spaces → Click 'View Details' → Click 'Request to Book' → Pay 20% advance via UPI → Enter your 12-digit UTR number. Done! 🎉",
    "Your advance payment is 20% of the total price. The remaining 80% is paid on the event day directly to the venue.",
    "You'll receive a confirmation once our AI verifies your UTR number — usually within 30 minutes."
  ],
  utr: [
    "Your UTR (Unique Transaction Reference) is a 12-digit number you get after any UPI payment. Check your GPay/PhonePe/Paytm transaction history.",
    "UTR looks like: 123456789012 — exactly 12 digits. Go to your UPI app → Recent Transactions → Find your Citiviser payment → Copy the UTR."
  ],
  refund: [
    "Refund policy: 72+ hours before event = 50% refund. 24–72 hours = 25% refund. Under 24 hours = no refund. Vendor cancels = 100% refund to you.",
    "To request a refund, email citiviser@gmail.com with your booking details and UTR number."
  ],
  host: [
    "To list your venue: Go to host.html → Login with Google → Click 'Add Listing' → Fill in details → Submit for AI verification. It goes live within 24 hours! 🏢",
    "Citiviser charges 10% commission only when you earn. Zero listing fees. Zero monthly charges.",
    "AI verification checks your listing for accuracy, image quality and pricing fairness. You'll get a verified badge once approved."
  ],
  payment: [
    "We accept all UPI apps: GPay, PhonePe, Paytm, BHIM and any UPI-enabled bank app.",
    "Our UPI ID for advance payments: 7df1580691744002bdad@okaxis"
  ],
  contact: [
    "Reach us at citiviser@gmail.com — we respond within 24 hours. 📧",
    "For urgent issues, email citiviser@gmail.com with subject: URGENT - [your issue]"
  ],
  error: [
    "Hmm, I'm not sure about that. Could you rephrase? Or email citiviser@gmail.com for help.",
    "I didn't quite catch that! Try asking about: booking, payments, refunds, listing a venue, or contact info."
  ]
};

function civiMatch(msg) {
  const m = msg.toLowerCase();
  if (m.match(/book|reserve|venue|space|hall|farm/)) return 'booking';
  if (m.match(/utr|transaction|reference|number|12/)) return 'utr';
  if (m.match(/refund|cancel|money back|return/)) return 'refund';
  if (m.match(/list|host|vendor|owner|add|earn/)) return 'host';
  if (m.match(/pay|upi|gpay|phonepe|paytm|advance/)) return 'payment';
  if (m.match(/contact|email|support|help|call/)) return 'contact';
  if (m.match(/hi|hello|hey|namaste|start/)) return 'greeting';
  return 'error';
}

function civiReply(msg) {
  const cat = civiMatch(msg);
  const arr = CIVI_KB[cat];
  return arr[Math.floor(Math.random() * arr.length)];
}

// ─── INJECT CIVI CHATBOT UI ────────────────────────────────
export function injectCivi() {
  if (document.getElementById('civiRoot')) return;
  const el = document.createElement('div');
  el.id = 'civiRoot';
  el.innerHTML = `
    <style>
      #civiRoot * { box-sizing: border-box; font-family: 'Plus Jakarta Sans', sans-serif; }
      #civiFab {
        position: fixed; bottom: 24px; right: 24px; z-index: 9999;
        width: 60px; height: 60px; border-radius: 50%;
        background: linear-gradient(135deg, #0b4a7d, #f26b21);
        border: none; cursor: pointer; display: flex; align-items: center;
        justify-content: center; box-shadow: 0 8px 30px rgba(11,74,125,0.45);
        transition: all 0.3s; color: white; font-size: 1.5rem;
        animation: civiPulse 3s infinite;
      }
      #civiFab:hover { transform: scale(1.12) rotate(-5deg); }
      @keyframes civiPulse {
        0%,100% { box-shadow: 0 8px 30px rgba(11,74,125,0.45); }
        50% { box-shadow: 0 8px 40px rgba(242,107,33,0.6); }
      }
      #civiWindow {
        position: fixed; bottom: 96px; right: 24px; z-index: 9998;
        width: 360px; max-width: calc(100vw - 32px);
        background: white; border-radius: 24px;
        box-shadow: 0 25px 60px rgba(7,54,92,0.25);
        display: none; flex-direction: column; overflow: hidden;
        border: 1px solid #e8eef4;
        animation: civiSlide 0.3s ease;
      }
      @keyframes civiSlide { from { opacity:0; transform:translateY(20px) scale(0.95); } to { opacity:1; transform:translateY(0) scale(1); } }
      #civiWindow.open { display: flex; }
      #civiHeader {
        background: linear-gradient(135deg, #07365c, #0b4a7d);
        padding: 1rem 1.25rem;
        display: flex; align-items: center; gap: 0.75rem;
      }
      #civiAvatar {
        width: 42px; height: 42px; border-radius: 50%;
        background: linear-gradient(135deg, #f26b21, #ff8c42);
        display: flex; align-items: center; justify-content: center;
        font-size: 1.2rem; font-weight: 900; color: white; flex-shrink: 0;
        border: 2px solid rgba(255,255,255,0.3);
      }
      #civiMsgs {
        flex: 1; overflow-y: auto; padding: 1rem; max-height: 320px;
        display: flex; flex-direction: column; gap: 0.75rem;
        background: #f8fafc;
      }
      #civiMsgs::-webkit-scrollbar { width: 4px; }
      #civiMsgs::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 4px; }
      .civi-msg {
        max-width: 85%; padding: 0.75rem 1rem; border-radius: 16px;
        font-size: 0.82rem; line-height: 1.55; font-weight: 500;
        animation: msgPop 0.25s ease;
      }
      @keyframes msgPop { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
      .civi-msg.bot { background: white; color: #1e293b; align-self: flex-start; border-bottom-left-radius: 4px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); border: 1px solid #e8eef4; }
      .civi-msg.user { background: linear-gradient(135deg, #0b4a7d, #1a6bb5); color: white; align-self: flex-end; border-bottom-right-radius: 4px; }
      .civi-typing { display: flex; gap: 4px; align-items: center; padding: 0.6rem 0.9rem; background: white; border-radius: 16px; border-bottom-left-radius: 4px; align-self: flex-start; border: 1px solid #e8eef4; }
      .civi-dot { width: 7px; height: 7px; background: #94a3b8; border-radius: 50%; animation: typingBounce 1.2s infinite; }
      .civi-dot:nth-child(2) { animation-delay: 0.2s; }
      .civi-dot:nth-child(3) { animation-delay: 0.4s; }
      @keyframes typingBounce { 0%,60%,100% { transform:translateY(0); } 30% { transform:translateY(-6px); background:#0b4a7d; } }
      #civiQuickReplies {
        padding: 0.5rem 1rem; display: flex; gap: 0.5rem; flex-wrap: wrap;
        background: white; border-top: 1px solid #f1f5f9;
      }
      .civi-qr {
        background: #eff6ff; color: #0b4a7d; border: 1px solid #bfdbfe;
        border-radius: 20px; padding: 0.3rem 0.75rem; font-size: 0.72rem;
        font-weight: 700; cursor: pointer; transition: all 0.2s; white-space: nowrap;
      }
      .civi-qr:hover { background: #0b4a7d; color: white; border-color: #0b4a7d; }
      #civiInputRow {
        padding: 0.75rem 1rem; display: flex; gap: 0.5rem; background: white;
        border-top: 1px solid #f1f5f9;
      }
      #civiInput {
        flex: 1; padding: 0.65rem 1rem; border: 2px solid #e2e8f0; border-radius: 12px;
        font-size: 0.82rem; font-family: 'Plus Jakarta Sans', sans-serif;
        font-weight: 500; outline: none; transition: border-color 0.2s; color: #1e293b;
      }
      #civiInput:focus { border-color: #0b4a7d; }
      #civiSend {
        width: 38px; height: 38px; background: linear-gradient(135deg, #0b4a7d, #1a6bb5);
        border: none; border-radius: 10px; cursor: pointer; display: flex;
        align-items: center; justify-content: center; transition: all 0.2s; flex-shrink: 0;
      }
      #civiSend:hover { transform: scale(1.05); }
      #civiOnline {
        width: 9px; height: 9px; background: #4ade80; border-radius: 50%;
        display: inline-block; animation: onlinePulse 2s infinite;
      }
      @keyframes onlinePulse { 0%,100% { opacity:1; } 50% { opacity:0.4; } }
    </style>

    <!-- FAB -->
    <button id="civiFab" onclick="window.toggleCivi()" aria-label="Chat with Civi">
      <span id="civiFabIcon">💬</span>
    </button>

    <!-- WINDOW -->
    <div id="civiWindow">
      <div id="civiHeader">
        <div id="civiAvatar">C</div>
        <div style="flex:1;">
          <div style="font-weight:900;color:white;font-size:0.95rem;">Civi</div>
          <div style="font-size:0.72rem;color:#bfdbfe;display:flex;align-items:center;gap:0.4rem;">
            <span id="civiOnline"></span> AI Assistant · Citiviser
          </div>
        </div>
        <button onclick="window.toggleCivi()" style="background:rgba(255,255,255,0.1);border:none;color:white;width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:1rem;display:flex;align-items:center;justify-content:center;">✕</button>
      </div>

      <div id="civiMsgs"></div>

      <div id="civiQuickReplies">
        <span class="civi-qr" onclick="window.civiSendQuick('How to book?')">📅 How to book?</span>
        <span class="civi-qr" onclick="window.civiSendQuick('What is UTR?')">🔢 What is UTR?</span>
        <span class="civi-qr" onclick="window.civiSendQuick('Refund policy')">💰 Refunds</span>
        <span class="civi-qr" onclick="window.civiSendQuick('List my venue')">🏢 List venue</span>
        <span class="civi-qr" onclick="window.civiSendQuick('Contact support')">📧 Contact</span>
      </div>

      <div id="civiInputRow">
        <input id="civiInput" placeholder="Ask Civi anything..." onkeydown="if(event.key==='Enter') window.civiSend()">
        <button id="civiSend" onclick="window.civiSend()">
          <svg width="16" height="16" fill="none" stroke="white" stroke-width="2.5" viewBox="0 0 24 24"><path d="M22 2L11 13"/><path d="M22 2L15 22 11 13 2 9l20-7z"/></svg>
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(el);

  // Show welcome message
  setTimeout(() => {
    appendCiviMsg(CIVI_KB.greeting[0], 'bot');
    if (CIVI.user) {
      setTimeout(() => appendCiviMsg(`${ASI.getGreeting()} ${ASI.getPersonalizedSuggestion()}`, 'bot'), 800);
    }
  }, 500);
}

function appendCiviMsg(text, type) {
  const msgs = document.getElementById('civiMsgs');
  if (!msgs) return;
  const div = document.createElement('div');
  div.className = `civi-msg ${type}`;
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function showCiviTyping() {
  const msgs = document.getElementById('civiMsgs');
  if (!msgs) return;
  const div = document.createElement('div');
  div.className = 'civi-typing';
  div.id = 'civiTyping';
  div.innerHTML = '<div class="civi-dot"></div><div class="civi-dot"></div><div class="civi-dot"></div>';
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

// Expose globally
window.toggleCivi = function() {
  const win = document.getElementById('civiWindow');
  const icon = document.getElementById('civiFabIcon');
  if (!win) return;
  const isOpen = win.classList.toggle('open');
  icon.textContent = isOpen ? '✕' : '💬';
};

window.civiSend = function() {
  const inp = document.getElementById('civiInput');
  if (!inp) return;
  const msg = inp.value.trim();
  if (!msg) return;
  inp.value = '';
  appendCiviMsg(msg, 'user');
  ASI.track('search', msg);
  showCiviTyping();
  setTimeout(() => {
    const typing = document.getElementById('civiTyping');
    if (typing) typing.remove();
    appendCiviMsg(civiReply(msg), 'bot');
  }, 900 + Math.random() * 600);
};

window.civiSendQuick = function(msg) {
  const inp = document.getElementById('civiInput');
  if (inp) inp.value = msg;
  window.civiSend();
};

// ─── INJECT NOTIFICATION BELL UI ──────────────────────────
export function injectNotifBell(container) {
  if (!container || document.getElementById('notifBell')) return;
  const btn = document.createElement('button');
  btn.id = 'notifBell';
  btn.title = 'Notifications';
  btn.style.cssText = 'position:relative;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:white;width:40px;height:40px;border-radius:12px;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:1.1rem;transition:all 0.2s;';
  btn.innerHTML = `🔔<span id="notifBadge" style="position:absolute;top:-5px;right:-5px;background:#f26b21;color:white;font-size:0.6rem;font-weight:900;width:18px;height:18px;border-radius:50%;display:none;align-items:center;justify-content:center;border:2px solid white;"></span>`;
  btn.onclick = () => toggleNotifPanel();
  btn.onmouseover = () => btn.style.background = 'rgba(255,255,255,0.2)';
  btn.onmouseout = () => btn.style.background = 'rgba(255,255,255,0.1)';
  container.appendChild(btn);
  injectNotifPanel();
}

function injectNotifPanel() {
  if (document.getElementById('notifPanel')) return;
  const panel = document.createElement('div');
  panel.id = 'notifPanel';
  panel.style.cssText = 'position:fixed;top:70px;right:16px;width:340px;max-width:calc(100vw - 32px);background:white;border-radius:20px;box-shadow:0 20px 50px rgba(7,54,92,0.2);border:1px solid #e8eef4;z-index:8888;display:none;overflow:hidden;';
  panel.innerHTML = `
    <div style="background:linear-gradient(135deg,#07365c,#0b4a7d);padding:1rem 1.25rem;display:flex;align-items:center;justify-content:space-between;">
      <div style="color:white;font-weight:900;font-size:0.95rem;">🔔 Notifications</div>
      <div style="display:flex;gap:0.5rem;">
        <button onclick="window.markNotifRead()" style="background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:white;font-size:0.7rem;font-weight:700;padding:0.25rem 0.75rem;border-radius:8px;cursor:pointer;">Mark all read</button>
        <button onclick="document.getElementById('notifPanel').style.display='none'" style="background:rgba(255,255,255,0.1);border:none;color:white;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:0.9rem;">✕</button>
      </div>
    </div>
    <div id="notifList" style="max-height:340px;overflow-y:auto;padding:0.75rem;display:flex;flex-direction:column;gap:0.5rem;">
      <div style="text-align:center;padding:2rem;color:#94a3b8;font-size:0.85rem;font-weight:600;">No notifications yet</div>
    </div>
  `;
  document.body.appendChild(panel);
}

function toggleNotifPanel() {
  const p = document.getElementById('notifPanel');
  if (!p) return;
  p.style.display = p.style.display === 'block' ? 'none' : 'block';
  renderNotifList();
}

function renderNotifList() {
  const list = document.getElementById('notifList');
  if (!list) return;
  if (!CIVI.notifications.length) {
    list.innerHTML = '<div style="text-align:center;padding:2rem;color:#94a3b8;font-size:0.85rem;font-weight:600;">No notifications yet</div>';
    return;
  }
  list.innerHTML = CIVI.notifications.map(n => `
    <div style="background:${n.read ? '#f8fafc' : '#eff6ff'};border:1px solid ${n.read ? '#e8eef4' : '#bfdbfe'};border-radius:14px;padding:0.85rem;">
      <div style="display:flex;align-items:flex-start;gap:0.75rem;">
        <span style="font-size:1.3rem;">${n.icon || '🔔'}</span>
        <div style="flex:1;">
          <div style="font-weight:${n.read ? '600' : '800'};color:#1e293b;font-size:0.82rem;">${n.title || ''}</div>
          <div style="color:#64748b;font-size:0.75rem;margin-top:0.2rem;">${n.message || ''}</div>
          <div style="color:#94a3b8;font-size:0.68rem;margin-top:0.3rem;">${n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN') : ''}</div>
        </div>
        ${!n.read ? '<span style="width:8px;height:8px;background:#0b4a7d;border-radius:50%;flex-shrink:0;margin-top:4px;"></span>' : ''}
      </div>
    </div>
  `).join('');
}

window.markNotifRead = function() {
  if (CIVI.user) markAllRead(CIVI.user.email, CIVI.role || 'guest');
  document.getElementById('notifPanel').style.display = 'none';
};

// Close panel on outside click
document.addEventListener('click', (e) => {
  const panel = document.getElementById('notifPanel');
  const bell = document.getElementById('notifBell');
  if (panel && bell && !panel.contains(e.target) && !bell.contains(e.target)) {
    panel.style.display = 'none';
  }
});
