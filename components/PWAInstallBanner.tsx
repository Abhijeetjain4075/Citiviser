'use client';

import { useEffect, useState } from 'react';
import { Download, X, Smartphone } from 'lucide-react';

// Dismissal persistence: without this, the banner re-appeared on EVERY
// homepage visit — popup-spam conditioning. A dismissal is remembered for
// 7 days; acceptance installs immediately.
const DISMISS_KEY = 'cv_pwa_banner_dismissed_at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function isDismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return at > 0 && Date.now() - at < DISMISS_TTL_MS;
  } catch { return false; }
}

function persistDismissal() {
  try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ }
}

export default function PWAInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    if (isDismissedRecently()) return;

    // 1. beforeinstallprompt wired below with cleanup (StrictMode-safe).
    const onBeforeInstall = (e: Event) => {
      // Prevent the mini-infobar from appearing on mobile
      e.preventDefault();
      // Stash the event so it can be triggered later.
      setDeferredPrompt(e as any);
      // Show our custom banner
      setIsVisible(true);
    };
    const onInstalled = () => {
      setIsVisible(false);
      setDeferredPrompt(null);
      persistDismissal(); // installed — never nag again
    };
    // 2. Hide banner if the app is already installed
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('beforeinstallprompt', onBeforeInstall as EventListener);
    return () => {
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall as EventListener);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt || isInstalling) return;
    setIsInstalling(true);
    try {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } catch {
      // Installation is optional; do not block navigation on unsupported browsers.
    } finally {
      setDeferredPrompt(null);
      setIsInstalling(false);
      setIsVisible(false);
    }
  };

  if (!isVisible) return null;

  return (
    <div className="relative z-10 w-full animate-in slide-in-from-top duration-500" role="region" aria-label="Install Citiviser">
      <div className="bg-[#0A4D92] text-white shadow-2xl border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          
          {/* Left Side: Branding & Info */}
          <div className="flex items-center gap-3">
            <div className="bg-white/10 p-2 rounded-xl">
              <Smartphone className="w-5 h-5 text-blue-200" />
            </div>
            <div>
              <h3 className="text-sm font-black leading-tight flex items-center gap-1.5">
                Install Citiviser
              </h3>
              <p className="text-[10px] text-blue-100 font-medium flex items-center gap-1">
                <span>Add this web app to your home screen</span>
              </p>
            </div>
          </div>

          {/* Right Side: Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isInstalling || !deferredPrompt}
              onClick={handleInstallClick}
              className="min-h-11 bg-[#F26B21] hover:bg-[#d95a16] text-white text-xs font-black px-5 py-2.5 rounded-full shadow-lg transition-transform active:scale-95 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Download className="w-3.5 h-3.5" />
              {isInstalling ? "Opening..." : "Install"}
            </button>
            
            <button
              onClick={() => { persistDismissal(); setIsVisible(false); }}
              className="w-11 h-11 flex items-center justify-center hover:bg-white/10 rounded-full transition-colors"
              type="button"
              aria-label="Dismiss install suggestion"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

        </div>
      </div>
      
      {/* Visual Spacer to prevent layout jump if necessary */}
      <div className="h-px w-full bg-gradient-to-r from-transparent via-white/20 to-transparent" />
    </div>
  );
}
