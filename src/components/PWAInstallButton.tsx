import React, { useState } from 'react';
import { Download, Share, Smartphone, X, PlusSquare, MoreVertical } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Hide when already running in standalone installed PWA mode
  if (isInstalled) {
    return null;
  }

  // Native Chromium / Android Chrome / Desktop install prompt
  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition cursor-pointer whitespace-nowrap shrink-0 border border-emerald-700"
        title="Install Felix Store App for full-screen standalone access"
      >
        <Download size={14} />
        <span>Install App</span>
      </button>
    );
  }

  // iOS (Safari / Chrome) or Android fallback manual Add to Home Screen guide
  if (isIOS || isAndroid) {
    return (
      <>
        <button
          onClick={() => setShowGuideModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-400 font-bold text-xs transition cursor-pointer whitespace-nowrap shrink-0"
          title="Add Felix Store App to Home Screen"
        >
          <Smartphone size={14} className="text-emerald-700" />
          <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
        </button>

        {showGuideModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
            <div className="w-full max-w-md rounded-2xl bg-white border border-slate-300 shadow-2xl overflow-hidden">
              <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Smartphone size={18} className="text-emerald-400" />
                  <h3 className="text-sm font-extrabold">
                    {isIOS ? 'Install on iPhone / iPad' : 'Install Felix Store App'}
                  </h3>
                </div>
                <button
                  onClick={() => setShowGuideModal(false)}
                  className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
                {isIOS ? (
                  <>
                    <p className="font-semibold text-slate-900">
                      To use Felix Store App in full-screen standalone mode on iPhone / iPad (Chrome or Safari):
                    </p>
                    <ol className="space-y-3">
                      <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <Share size={16} className="text-blue-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Step 1:</strong> Tap the <strong>Share</strong> button in your browser toolbar (top-right in Chrome, bottom bar in Safari).
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <PlusSquare size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Step 2:</strong> Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                        </span>
                      </li>
                    </ol>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-slate-900">
                      To install Felix Store App in full-screen standalone mode on Android Chrome:
                    </p>
                    <ol className="space-y-3">
                      <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <MoreVertical size={16} className="text-slate-700 shrink-0 mt-0.5" />
                        <span>
                          <strong>Step 1:</strong> Tap the <strong>Menu (⋮)</strong> icon in the top-right corner of Chrome.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <Download size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Step 2:</strong> Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                        </span>
                      </li>
                    </ol>
                  </>
                )}

                <button
                  onClick={() => setShowGuideModal(false)}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
