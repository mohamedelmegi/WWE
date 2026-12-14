import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Send, Shield, Square, Trash2, Volume2, X } from 'lucide-react';
import { GlobalChatMessage } from '../types/game';
import { getPersistentClientId } from '../utils/clientIdentity';
import { getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';

interface GlobalChatWidgetProps {
  open: boolean;
  onClose: () => void;
  playerName: string;
  playerAvatar?: string;
  authUid?: string | null;
  messages: GlobalChatMessage[];
  onSendMessage: (payload: {
    text: string;
    voiceUrl?: string;
    voiceDurationSec?: number;
  }) => boolean;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio blob'));
    reader.readAsDataURL(blob);
  });
}

export const GlobalChatWidget: React.FC<GlobalChatWidgetProps> = ({
  open,
  onClose,
  playerName,
  authUid,
  messages,
  onSendMessage,
}) => {
  const clientId = useMemo(() => getPersistentClientId(authUid), [authUid]);
  const [textInput, setTextInput] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const recordSecondsRef = useRef(0);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const handleStartRecording = async () => {
    setMicError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicError('متصفحك الحالي لا يدعم تسجيل الرسائل الصوتية.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];
      recordSecondsRef.current = 0;
      setRecordSeconds(0);

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          audioChunksRef.current.push(evt.data);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      soundEngine.playClick();

      timerRef.current = window.setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
        if (recordSecondsRef.current >= 90) {
          void handleFinishAndSendVoice();
        }
      }, 1000);
    } catch {
      setMicError('يرجى السماح بصلاحية الميكروفون من المتصفح لإرسال رسالة صوتية.');
      stopTracks();
      setRecording(false);
    }
  };

  const handleCancelRecording = () => {
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.stop();
    }
    stopTracks();
    audioChunksRef.current = [];
    setRecording(false);
    setRecordSeconds(0);
  };

  const handleFinishAndSendVoice = async () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    mediaRecorderRef.current = null;
    const duration = Math.max(1, recordSecondsRef.current);
    setRecording(false);
    setUploadingVoice(true);
    setMicError(null);

    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      if (rec.state !== 'inactive') {
        rec.stop();
      } else {
        resolve();
      }
    });
    stopTracks();

    try {
      const mimeType = rec.mimeType || 'audio/webm';
      const blob = new Blob(audioChunksRef.current, { type: mimeType });
      audioChunksRef.current = [];
      if (blob.size === 0) {
        setMicError('التسجيل فارغ، حاول التحدث لفترة أطول قليلاً.');
        return;
      }
      const dataUrl = await blobToBase64(blob);
      const res = await fetch('/api/global-chat/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: dataUrl, mimeType }),
      });
      if (!res.ok) {
        setMicError('تعذر حفظ الفويس على السيرفر. حاول مرة أخرى.');
        return;
      }
      const json = (await res.json()) as { voiceUrl?: string };
      if (!json.voiceUrl) {
        setMicError('حدث خطأ أثناء رفع الملف الصوتي.');
        return;
      }
      soundEngine.playCardFlip();
      onSendMessage({
        text: textInput.trim(),
        voiceUrl: json.voiceUrl,
        voiceDurationSec: duration,
      });
      setTextInput('');
    } catch {
      setMicError('فشل إرسال الرسالة الصوتية.');
    } finally {
      setUploadingVoice(false);
      setRecordSeconds(0);
    }
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textInput.trim();
    if (!clean) return;
    soundEngine.playClick();
    const ok = onSendMessage({ text: clean });
    if (ok) setTextInput('');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-xl h-[86vh] sm:h-[80vh] rounded-t-2xl sm:rounded-2xl border-2 border-cyan-400/45 bg-[#0C111C] shadow-[0_24px_70px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 bg-gradient-to-l from-[#122035] via-[#0D1320] to-[#121927] border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-cyan-400" />
              <h2 className="text-base font-black text-white">الشات العام للاعبين (نص + فويس)</h2>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              دردشة مفتوحة لكل اللاعبين والتيمات · جميع الرسائل والفويسات محفوظة دائماً
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 cursor-pointer"
            aria-label="إغلاق الشات العام"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Messages List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#090D16]">
          {messages.length === 0 ? (
            <div className="text-center py-12 text-xs text-slate-400 space-y-2">
              <Volume2 className="w-8 h-8 text-cyan-400/50 mx-auto" />
              <p>لا توجد رسائل بعد في الشات العام. ابدأ أول رسالة نصية أو صوتية!</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.senderClientId === clientId;
              const tpl = getTemplate(msg.senderAvatar || 'roman_reigns');
              return (
                <div
                  key={msg.id}
                  className={`rounded-2xl border p-3 space-y-2 ${
                    isMe
                      ? 'border-cyan-400/45 bg-cyan-950/25'
                      : 'border-white/10 bg-[#111827]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={tpl.imageUrl}
                        alt={msg.senderName}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover object-top border border-amber-400/70 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-xs font-black truncate ${isMe ? 'text-cyan-300' : 'text-amber-300'}`}>
                            {msg.senderName} {isMe ? '(أنت)' : ''}
                          </span>
                          {msg.teamName && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                              <Shield className="w-2.5 h-2.5" />
                              <span>{msg.teamName}</span>
                              {msg.teamRank ? <span>#{msg.teamRank}</span> : null}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500 shrink-0 font-mono">
                      {new Date(msg.timestamp).toLocaleTimeString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {msg.text && (
                    <p className="text-xs sm:text-sm text-slate-100 leading-relaxed break-words">
                      {msg.text}
                    </p>
                  )}

                  {msg.voiceUrl && (
                    <div className="rounded-xl bg-black/50 border border-cyan-400/30 p-2 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold text-cyan-300">
                        <span className="flex items-center gap-1">
                          <Mic className="w-3 h-3" />
                          <span>رسالة صوتية (فويس)</span>
                        </span>
                        {msg.voiceDurationSec ? (
                          <span className="font-mono">{msg.voiceDurationSec} ثانية</span>
                        ) : null}
                      </div>
                      <audio controls preload="none" src={msg.voiceUrl} className="w-full h-8" />
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Footer Controls */}
        <div className="p-3.5 bg-[#101624] border-t border-white/10 space-y-2">
          {micError && (
            <div className="text-[11px] font-bold text-rose-300 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
              <MicOff className="w-3.5 h-3.5 shrink-0" />
              <span>{micError}</span>
            </div>
          )}

          {recording ? (
            <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black text-rose-200">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                <span>جاري تسجيل فويس...</span>
                <span className="font-mono text-white">
                  {String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:
                  {String(recordSeconds % 60).padStart(2, '0')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>إلغاء</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinishAndSendVoice()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer flex items-center gap-1"
                >
                  <Square className="w-3 h-3 fill-slate-950" />
                  <span>إرسال الفويس</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitText} className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploadingVoice}
                onClick={() => void handleStartRecording()}
                className="p-2.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/50 text-rose-200 cursor-pointer disabled:opacity-45 shrink-0"
                title="سجّل رسالة صوتية (فويس)"
              >
                <Mic className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={`اكتب رسالة للجميع باسم ${playerName}...`}
                maxLength={450}
                className="flex-1 bg-[#080C14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />

              <button
                type="submit"
                disabled={!textInput.trim() || uploadingVoice}
                className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{uploadingVoice ? 'رفع...' : 'إرسال'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
