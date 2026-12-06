import React, { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useVoice, type VoicePreset } from '@/src/voice/VoiceContext';

interface VoiceAssistantBarProps {
  hasAnyData: boolean;
}

const VOICE_OPTIONS: VoicePreset[] = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'];

export const VoiceAssistantBar: React.FC<VoiceAssistantBarProps> = ({ hasAnyData }) => {
  const {
    connectionState,
    hasMicActive,
    isMicMuted,
    isModelSpeaking,
    hoverVoiceEnabled,
    lastHoveredReadout,
    voiceName,
    errorMessage,
    transcripts,
    stopVoiceSession,
    toggleMicMute,
    setVoiceName,
    setHoverVoiceEnabled,
    sendTextPrompt,
    clearTranscripts,
    isDialogOpen,
    dialogAnchor,
    openVoiceDialog,
    closeVoiceDialog,
    toggleVoiceDialog,
  } = useVoice();

  const [draftText, setDraftText] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const isConnected = connectionState === 'connected';
  const isConnecting = connectionState === 'connecting';

  useEffect(() => {
    if (isDialogOpen) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [transcripts, isDialogOpen]);

  // Vanish the dialog box immediately when clicking outside or pressing Escape
  useEffect(() => {
    if (!isDialogOpen) return;

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Element | null;
      if (
        target &&
        (dialogRef.current?.contains(target) ||
          dockRef.current?.contains(target) ||
          target.closest('[data-voice-trigger="true"]'))
      ) {
        return;
      }
      closeVoiceDialog();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeVoiceDialog();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDialogOpen, closeVoiceDialog]);

  const quickCommands = hasAnyData
    ? [
        'Summarize overall KPIs',
        'Top keywords by ROAS',
        'Guaranteed Top Slot metrics',
        'Which SKUs need reorder?',
        'Open Ad Property under MoM',
        'Download Master Excel',
      ]
    : [
        'Load sample CSVs',
        'What reports should I upload?',
        'Open Ad report upload',
      ];

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim()) return;
    openVoiceDialog(dialogAnchor, false);
    sendTextPrompt(draftText);
    setDraftText('');
  };

  const statusText = isConnecting
    ? 'Connecting...'
    : isModelSpeaking
    ? 'Speaking...'
    : isConnected && hasMicActive && !isMicMuted
    ? 'Listening...'
    : isConnected && isMicMuted
    ? 'Mic Muted'
    : isConnected
    ? 'Dialog Ready'
    : 'Voice Assistant';

  const dialogPositionClass =
    dialogAnchor === 'top'
      ? 'fixed top-16 right-4 sm:right-6 z-50'
      : 'fixed bottom-20 right-4 sm:right-6 z-50';

  return (
    <>
      {isDialogOpen && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label="Voice Assistant Dialog"
          className={`${dialogPositionClass} w-[370px] sm:w-[420px] max-w-[calc(100vw-2rem)] bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden flex flex-col`}
        >
          <div className="px-4 py-2.5 bg-gradient-to-r from-[#1E3A8A] to-[#1D4ED8] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isConnected && hasMicActive && !isMicMuted ? (
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
                </span>
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-sky-200 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight truncate">
                  Instamart Voice Analyst
                </div>
                <div className="text-[10.5px] text-sky-100/90 leading-tight">
                  {statusText} · Click outside to dismiss
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <label htmlFor="voice-preset-select" className="sr-only">
                Voice Persona
              </label>
              <select
                id="voice-preset-select"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as VoicePreset)}
                className="px-2 py-1 text-[11px] font-medium text-slate-800 bg-white/95 border border-white/30 rounded focus:outline-none cursor-pointer"
                title="Select Gemini Live voice"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>

              {transcripts.length > 0 && (
                <button
                  type="button"
                  onClick={clearTranscripts}
                  className="p-1 text-sky-100 hover:text-white hover:bg-white/10 rounded cursor-pointer"
                  aria-label="Clear voice dialog history"
                  title="Clear dialog"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={closeVoiceDialog}
                className="p-1 text-sky-100 hover:text-white hover:bg-white/10 rounded cursor-pointer"
                aria-label="Close dialog box"
                title="Close dialog (keeps listening if active)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 text-[11.5px] text-amber-900">
              {errorMessage}
            </div>
          )}

          {lastHoveredReadout && (
            <div className="px-3.5 py-1.5 bg-sky-50 border-b border-sky-200 text-[11px] text-[#1E3A8A] truncate">
              Trend hover: {lastHoveredReadout}
            </div>
          )}

          <div className="px-3.5 py-3 max-h-72 overflow-y-auto custom-scrollbar flex flex-col gap-2 text-xs bg-white">
            {transcripts.length === 0 ? (
              <div className="text-slate-600 leading-relaxed space-y-2.5">
                <p className="text-xs text-slate-700">
                  {hasAnyData
                    ? 'Ask any question by voice or text about your uploaded metrics — Overview KPIs, Products, Campaigns, Ad Properties, Keywords, MoM changes, Trends, or Inventory stock levels. Answers play in voice and appear right here.'
                    : 'Voice Assistant is ready before upload. Ask what reports to upload, say "Load sample CSVs", or tap a quick action below.'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {quickCommands.map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => sendTextPrompt(cmd)}
                      className="px-2.5 py-1 text-[11px] font-medium text-[#1E3A8A] bg-blue-50/80 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors cursor-pointer text-left"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              transcripts.map((t) => (
                <div
                  key={t.id}
                  className={`px-3 py-2 rounded-xl max-w-[92%] leading-relaxed ${
                    t.role === 'user'
                      ? 'self-end bg-[#1D4ED8] text-white shadow-xs'
                      : t.role === 'action'
                      ? 'self-start bg-sky-50 text-[#1E3A8A] border border-sky-200 text-[11px] font-semibold'
                      : 'self-start bg-[#F8FAFC] text-slate-800 border border-[#E2E8F0]'
                  }`}
                >
                  {t.text}
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>

          {isConnected && (
            <div className="px-3.5 py-1.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {hasMicActive && (
                  <button
                    type="button"
                    onClick={toggleMicMute}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors flex items-center gap-1 cursor-pointer ${
                      isMicMuted
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-700 border-[#E2E8F0] hover:border-[#1D4ED8]'
                    }`}
                  >
                    {isMicMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                    <span>{isMicMuted ? 'Unmute Mic' : 'Mute Mic'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHoverVoiceEnabled(!hoverVoiceEnabled)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors flex items-center gap-1 cursor-pointer ${
                    hoverVoiceEnabled
                      ? 'bg-[#0284C7] text-white border-[#0284C7]'
                      : 'bg-white text-slate-700 border-[#E2E8F0] hover:border-[#1D4ED8]'
                  }`}
                >
                  {hoverVoiceEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                  <span>Hover Voice</span>
                </button>
              </div>
              <button
                type="button"
                onClick={stopVoiceSession}
                className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md transition-colors cursor-pointer"
              >
                End Voice
              </button>
            </div>
          )}

          <form
            onSubmit={handleSendText}
            className="px-3 py-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center gap-2"
          >
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Ask any data question (voice + dialog answer)..."
              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8]"
            />
            <button
              type="submit"
              disabled={!draftText.trim()}
              className="p-1.5 bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 text-white rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
              aria-label="Ask voice assistant"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Compact Bottom-Right Control Dock */}
      <div
        ref={dockRef}
        className="fixed bottom-4 right-4 sm:right-6 z-50 bg-white/95 backdrop-blur-sm border border-[#CBD5E1] rounded-2xl p-1.5 shadow-lg flex items-center gap-1.5 max-w-[calc(100vw-2rem)]"
      >
        <button
          type="button"
          onClick={() => toggleVoiceDialog('bottom')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
            isConnected
              ? 'bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white'
              : isConnecting
              ? 'bg-slate-700 text-white'
              : 'bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white'
          }`}
          title={
            isConnected
              ? 'Open/hide Voice Answer Dialog'
              : 'Click to start Voice Assistant (speaks & shows dialog)'
          }
        >
          {isConnecting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : isConnected && hasMicActive && !isMicMuted ? (
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
          ) : (
            <Mic className="w-3.5 h-3.5" />
          )}
          <span>
            {isConnecting
              ? 'Connecting...'
              : isConnected
              ? isModelSpeaking
                ? 'Speaking · Dialog'
                : 'Listening · Dialog'
              : 'Ask Voice AI'}
          </span>
        </button>

        {!isConnected && !isConnecting && (
          <button
            type="button"
            onClick={() => {
              if (isDialogOpen) closeVoiceDialog();
              else openVoiceDialog('bottom', false);
            }}
            className="px-2.5 py-2 text-xs font-medium text-slate-700 hover:text-[#1E3A8A] bg-[#F8FAFC] hover:bg-blue-50 border border-[#E2E8F0] rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
            title="Open question & answer dialog"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Dialog</span>
          </button>
        )}

        {isConnected && hasMicActive && (
          <button
            type="button"
            onClick={toggleMicMute}
            className={`px-2.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
              isMicMuted
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-[#F8FAFC] text-slate-700 border-[#E2E8F0] hover:border-[#1D4ED8]'
            }`}
            title={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{isMicMuted ? 'Muted' : 'Mic On'}</span>
          </button>
        )}

        {isConnected && (
          <button
            type="button"
            onClick={stopVoiceSession}
            className="px-2.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
            title="End Voice session"
          >
            <MicOff className="w-3.5 h-3.5" />
            <span>End</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setHoverVoiceEnabled(!hoverVoiceEnabled)}
          className={`px-2.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            hoverVoiceEnabled
              ? 'bg-[#0284C7] text-white border-[#0284C7]'
              : 'bg-[#F8FAFC] text-slate-700 border-[#E2E8F0] hover:border-[#1D4ED8] hover:text-[#1E3A8A]'
          }`}
          title="Speak metrics automatically while hovering over Trend charts & tables"
        >
          {hoverVoiceEnabled ? (
            <Volume2 className="w-3.5 h-3.5" />
          ) : (
            <VolumeX className="w-3.5 h-3.5" />
          )}
          <span>Hover Voice</span>
        </button>
      </div>
    </>
  );
};
