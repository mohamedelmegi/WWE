import React, { useState } from 'react';
import { Check, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { soundEngine } from '../utils/sound';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    soundEngine.playClick();
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  const handleClick = async () => {
    soundEngine.playClick();
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span>تثبيت وتحميل اللعبة</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#121723] border border-amber-400/35 p-6 shadow-2xl space-y-4 text-right">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-white font-black text-lg">
                <Smartphone className="w-5 h-5 text-amber-400" />
                <span>تثبيت لعبة سوبر كارد الحلبة</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-xl bg-black/40 border border-white/10 p-4 text-xs text-slate-200 space-y-2 leading-relaxed">
                <div className="font-black text-amber-300">خطوات التثبيت على iPhone و iPad:</div>
                <p className="flex items-center gap-1.5">
                  <span>١. اضغط على زر</span>
                  <Share2 className="w-3.5 h-3.5 text-amber-400 inline" />
                  <strong>المشاركة (Share)</strong>
                  <span>في شريط Safari.</span>
                </p>
                <p>٢. مرر للأسفل واضغط على <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</p>
              </div>
            ) : (
              <div className="rounded-xl bg-black/40 border border-white/10 p-4 text-xs text-slate-200 space-y-2 leading-relaxed">
                <div className="font-black text-amber-300">طريقة التحميل على الموبايل أو الكمبيوتر:</div>
                <p>
                  ١. افتح رابط اللعبة في متصفح Chrome أو Edge خارج شاشة المعاينة، واضغط على{' '}
                  <strong>تثبيت التطبيق (Install App)</strong> أو <strong>إضافة للشاشة الرئيسية</strong>.
                </p>
                <p>
                  ٢. أي تحديث تضيفه للعبة مستقبلاً سيصل تلقائياً لكل اللاعبين بمجرد فتح التطبيق دون الحاجة لرابط جديد.
                </p>
              </div>
            )}

            {shareUrl && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-400">رابط اللعبة المباشر للمشاركة والتحميل:</div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    dir="ltr"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/10 text-xs font-stats text-slate-300 select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </>
  );
};
