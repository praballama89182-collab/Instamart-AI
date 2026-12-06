import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { AttributionMode, DashboardTabId } from '@/src/types/instamart';
import {
  downsampleFloat32,
  float32ToPcm16Base64,
  PcmAudioPlayer,
} from '@/src/voice/pcmAudio';

export type VoicePreset = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
export type VoiceConnectionState = 'idle' | 'connecting' | 'connected' | 'error';

export interface VoiceTranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'action';
  text: string;
  timestamp: number;
}

export interface SubViewNavRequest {
  tab: DashboardTabId;
  subView: string;
  nonce: number;
}

import type { WorkspaceQueryInput } from '@/src/voice/workspaceQueryEngine';

export interface VoiceToolHandlers {
  onSwitchTab: (tab: DashboardTabId, subView?: string) => string;
  onSetFilters: (opts: { month?: string; attributionMode?: AttributionMode }) => string;
  onDownloadReport: (report: string) => Promise<{ ok: boolean; message: string }>;
  onQueryWorkspaceData: (input: WorkspaceQueryInput) => Record<string, unknown>;
  onTriggerUploadAction: (
    action:
      | 'load_sample'
      | 'open_ad_upload'
      | 'open_sales_upload'
      | 'open_inventory_upload'
      | 'toggle_upload_drawer'
  ) => Promise<{ ok: boolean; message: string }>;
}

interface VoiceContextValue {
  connectionState: VoiceConnectionState;
  hasMicActive: boolean;
  isMicMuted: boolean;
  isModelSpeaking: boolean;
  hoverVoiceEnabled: boolean;
  lastHoveredReadout: string | null;
  voiceName: VoicePreset;
  errorMessage: string | null;
  transcripts: VoiceTranscriptEntry[];
  startVoiceSession: (opts?: { micEnabled?: boolean; initialPrompt?: string }) => Promise<void>;
  stopVoiceSession: () => void;
  toggleMicMute: () => void;
  setVoiceName: (v: VoicePreset) => void;
  setHoverVoiceEnabled: (enabled: boolean) => void;
  sendTextPrompt: (text: string) => void;
  reportTrendHover: (summary: string | null, speechText: string | null) => void;
  clearTranscripts: () => void;
  subViewRequest: SubViewNavRequest | null;
  clearSubViewRequest: () => void;
  isDialogOpen: boolean;
  dialogAnchor: 'top' | 'bottom';
  openVoiceDialog: (anchor?: 'top' | 'bottom', startListening?: boolean) => void;
  closeVoiceDialog: () => void;
  toggleVoiceDialog: (anchor?: 'top' | 'bottom') => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

export const useVoice = (): VoiceContextValue => {
  const ctx = useContext(VoiceContext);
  if (!ctx) {
    throw new Error('useVoice must be used inside VoiceProvider');
  }
  return ctx;
};

interface VoiceProviderProps {
  workspaceContextSummary: string;
  handlers: VoiceToolHandlers;
  children: React.ReactNode;
}

export const VoiceProvider: React.FC<VoiceProviderProps> = ({
  workspaceContextSummary,
  handlers,
  children,
}) => {
  const [connectionState, setConnectionState] = useState<VoiceConnectionState>('idle');
  const [hasMicActive, setHasMicActive] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);
  const [hoverVoiceEnabled, setHoverVoiceEnabledState] = useState(false);
  const [lastHoveredReadout, setLastHoveredReadout] = useState<string | null>(null);
  const [voiceName, setVoiceNameState] = useState<VoicePreset>('Zephyr');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<VoiceTranscriptEntry[]>([]);
  const [subViewRequest, setSubViewRequest] = useState<SubViewNavRequest | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [dialogAnchor, setDialogAnchor] = useState<'top' | 'bottom'>('top');

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);

  const isMicMutedRef = useRef(isMicMuted);
  isMicMutedRef.current = isMicMuted;

  const hoverVoiceRef = useRef(hoverVoiceEnabled);
  hoverVoiceRef.current = hoverVoiceEnabled;

  const isModelSpeakingRef = useRef(isModelSpeaking);
  isModelSpeakingRef.current = isModelSpeaking;

  const connectionStateRef = useRef(connectionState);
  connectionStateRef.current = connectionState;

  const contextSummaryRef = useRef(workspaceContextSummary);
  contextSummaryRef.current = workspaceContextSummary;

  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const hoverTimerRef = useRef<number | null>(null);
  const lastHoverKeyRef = useRef<string>('');
  const liveHoverSpeakingRef = useRef(false);
  const pendingInitialPromptRef = useRef<string | null>(null);

  const appendTranscript = useCallback(
    (role: VoiceTranscriptEntry['role'], text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setTranscripts((prev) => {
        const last = prev[prev.length - 1];
        // Merge streaming delta chunks from the same turn when under 2s apart
        if (
          last &&
          last.role === role &&
          role !== 'action' &&
          Date.now() - last.timestamp < 2500
        ) {
          const needsSpace =
            last.text.length > 0 &&
            !/\s$/.test(last.text) &&
            !/^[,.;:!?]/.test(clean);
          const merged = `${last.text}${needsSpace ? ' ' : ''}${clean}`;
          return [
            ...prev.slice(0, -1),
            { ...last, text: merged, timestamp: Date.now() },
          ];
        }
        return [
          ...prev.slice(-24),
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            role,
            text: clean,
            timestamp: Date.now(),
          },
        ];
      });
    },
    []
  );

  const stopAudioCapture = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    setHasMicActive(false);
  }, []);

  const stopVoiceSession = useCallback(() => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    pendingInitialPromptRef.current = null;
    stopAudioCapture();
    playerRef.current?.stopAll(setIsModelSpeaking);
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    setConnectionState('idle');
    setIsModelSpeaking(false);
    liveHoverSpeakingRef.current = false;
  }, [stopAudioCapture]);

  useEffect(() => {
    return () => {
      stopVoiceSession();
      playerRef.current?.close();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopVoiceSession]);

  // Push mid-session updates whenever workspace data, tab, or month filter changes
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && connectionState === 'connected') {
      ws.send(
        JSON.stringify({
          type: 'context_update',
          contextSummary: workspaceContextSummary,
        })
      );
    }
  }, [workspaceContextSummary, connectionState]);

  const setHoverVoiceEnabled = useCallback((enabled: boolean) => {
    setHoverVoiceEnabledState(enabled);
    if (!enabled) {
      setLastHoveredReadout(null);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  }, []);

  const executeToolCalls = useCallback(
    async (
      calls: Array<{ id: string; name: string; args: Record<string, unknown> }>
    ) => {
      const responses: Array<{
        id: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];

      for (const call of calls) {
        const args = call.args || {};
        try {
          if (call.name === 'switch_tab') {
            const tab = String(args.tab || 'overview') as DashboardTabId;
            const subView =
              typeof args.subView === 'string' && args.subView.trim()
                ? args.subView.trim()
                : undefined;
            const msg = handlersRef.current.onSwitchTab(tab, subView);
            if (subView) {
              setSubViewRequest({ tab, subView, nonce: Date.now() });
            }
            appendTranscript('action', msg);
            responses.push({
              id: call.id,
              name: call.name,
              response: { ok: true, message: msg },
            });
          } else if (call.name === 'set_filters') {
            const month =
              typeof args.month === 'string' ? args.month : undefined;
            const attributionMode =
              typeof args.attributionMode === 'string'
                ? (args.attributionMode as AttributionMode)
                : undefined;
            const msg = handlersRef.current.onSetFilters({
              month,
              attributionMode,
            });
            appendTranscript('action', msg);
            responses.push({
              id: call.id,
              name: call.name,
              response: { ok: true, message: msg },
            });
          } else if (call.name === 'download_report') {
            const report = String(args.report || 'current');
            const res = await handlersRef.current.onDownloadReport(report);
            appendTranscript('action', res.message);
            responses.push({
              id: call.id,
              name: call.name,
              response: res,
            });
          } else if (call.name === 'trigger_upload_action') {
            const action = String(args.action || 'toggle_upload_drawer') as
              | 'load_sample'
              | 'open_ad_upload'
              | 'open_sales_upload'
              | 'open_inventory_upload'
              | 'toggle_upload_drawer';
            const res = await handlersRef.current.onTriggerUploadAction(action);
            appendTranscript('action', res.message);
            responses.push({
              id: call.id,
              name: call.name,
              response: res,
            });
          } else if (call.name === 'query_workspace_data') {
            const domain = String(args.domain || 'overview') as WorkspaceQueryInput['domain'];
            const search = typeof args.search === 'string' ? args.search : undefined;
            const month = typeof args.month === 'string' ? args.month : undefined;
            const limit = typeof args.limit === 'number' ? args.limit : undefined;
            const dataRes = handlersRef.current.onQueryWorkspaceData({
              domain,
              search,
              month,
              limit,
            });
            responses.push({
              id: call.id,
              name: call.name,
              response: dataRes,
            });
          } else if (call.name === 'control_trend_hover_voice') {
            const enabled = Boolean(args.enabled);
            setHoverVoiceEnabled(enabled);
            const msg = enabled
              ? 'Trend hover voice narration enabled.'
              : 'Trend hover voice narration muted.';
            appendTranscript('action', msg);
            responses.push({
              id: call.id,
              name: call.name,
              response: { ok: true, enabled, message: msg },
            });
          } else {
            responses.push({
              id: call.id,
              name: call.name,
              response: { ok: false, message: `Unknown tool: ${call.name}` },
            });
          }
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Tool execution failed.';
          responses.push({
            id: call.id,
            name: call.name,
            response: { ok: false, message },
          });
        }
      }

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && responses.length > 0) {
        ws.send(JSON.stringify({ type: 'tool_result', responses }));
      }
    },
    [appendTranscript, setHoverVoiceEnabled]
  );

  const startVoiceSession = useCallback(
    async (opts?: { micEnabled?: boolean; initialPrompt?: string }) => {
      const wantMic = opts?.micEnabled !== false;
      if (connectionStateRef.current === 'connecting' || connectionStateRef.current === 'connected') {
        if (opts?.initialPrompt?.trim()) {
          const clean = opts.initialPrompt.trim();
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN && connectionStateRef.current === 'connected') {
            appendTranscript('user', clean);
            ws.send(JSON.stringify({ type: 'text', text: clean }));
          } else {
            pendingInitialPromptRef.current = clean;
          }
        }
        return;
      }

      if (opts?.initialPrompt?.trim()) {
        pendingInitialPromptRef.current = opts.initialPrompt.trim();
      }

      setErrorMessage(null);
      setConnectionState('connecting');

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }

      if (!playerRef.current) {
        playerRef.current = new PcmAudioPlayer();
      }

      let stream: MediaStream | null = null;
      if (wantMic && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch (err) {
          // Graceful fallback: keep session usable in typed-question + spoken-answer mode
          const msg =
            err instanceof Error
              ? `Microphone unavailable (${err.message}). You can still type questions below and hear voice replies.`
              : 'Microphone unavailable. You can still type questions below and hear voice replies.';
          setErrorMessage(msg);
          stream = null;
        }
      }

      mediaStreamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            voiceName,
            contextSummary: contextSummaryRef.current,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = String(msg.type || '');

        if (type === 'ready') {
          setConnectionState('connected');
          if (!stream) {
            setHasMicActive(false);
          } else {
            setErrorMessage(null);
            // Start 16kHz PCM streaming from mic
            try {
              const inputCtx = new AudioContext({ sampleRate: 16000 });
              inputCtxRef.current = inputCtx;
              const source = inputCtx.createMediaStreamSource(stream);
              const processor = inputCtx.createScriptProcessor(4096, 1, 1);
              processorRef.current = processor;

              // Zero-gain node prevents local mic monitoring echo while keeping processor active
              const silentGain = inputCtx.createGain();
              silentGain.gain.value = 0;

              processor.onaudioprocess = (e) => {
                if (isMicMutedRef.current) return;
                if (ws.readyState !== WebSocket.OPEN) return;
                const rawFloat = e.inputBuffer.getChannelData(0);
                const pcm16k = downsampleFloat32(rawFloat, inputCtx.sampleRate, 16000);
                const base64 = float32ToPcm16Base64(pcm16k);
                ws.send(JSON.stringify({ type: 'audio', data: base64 }));
              };

              source.connect(processor);
              processor.connect(silentGain);
              silentGain.connect(inputCtx.destination);
              setHasMicActive(true);
            } catch (err) {
              setHasMicActive(false);
              setErrorMessage(
                err instanceof Error ? err.message : 'Unable to start microphone audio stream.'
              );
            }
          }

          if (pendingInitialPromptRef.current) {
            const promptText = pendingInitialPromptRef.current;
            pendingInitialPromptRef.current = null;
            appendTranscript('user', promptText);
            ws.send(JSON.stringify({ type: 'text', text: promptText }));
          }
          return;
        }

      if (type === 'audio' && typeof msg.data === 'string') {
        playerRef.current?.enqueue(msg.data, setIsModelSpeaking);
        return;
      }

      if (type === 'interrupted') {
        playerRef.current?.stopAll(setIsModelSpeaking);
        liveHoverSpeakingRef.current = false;
        return;
      }

      if (type === 'turn_complete') {
        liveHoverSpeakingRef.current = false;
        return;
      }

      if (type === 'input_transcript' && typeof msg.text === 'string') {
        appendTranscript('user', msg.text);
        return;
      }

      if (type === 'output_transcript' && typeof msg.text === 'string') {
        appendTranscript('assistant', msg.text);
        return;
      }

      if (type === 'tool_call' && Array.isArray(msg.calls)) {
        void executeToolCalls(
          msg.calls as Array<{ id: string; name: string; args: Record<string, unknown> }>
        );
        return;
      }

      if (type === 'error') {
        const message =
          typeof msg.message === 'string'
            ? msg.message
            : 'Gemini Live voice connection error.';
        setErrorMessage(message);
        stopAudioCapture();
        playerRef.current?.stopAll(setIsModelSpeaking);
        setConnectionState('error');
        return;
      }

      if (type === 'session_closed') {
        stopAudioCapture();
        playerRef.current?.stopAll(setIsModelSpeaking);
        setConnectionState((prev) => (prev === 'error' ? 'error' : 'idle'));
      }
    };

    ws.onerror = () => {
      setErrorMessage('WebSocket connection failed. Verify server is running.');
      stopAudioCapture();
      setConnectionState('error');
    };

    ws.onclose = () => {
      stopAudioCapture();
      playerRef.current?.stopAll(setIsModelSpeaking);
      wsRef.current = null;
      setConnectionState((prev) => (prev === 'error' ? 'error' : 'idle'));
    };
  }, [voiceName, appendTranscript, executeToolCalls, stopAudioCapture, stopVoiceSession]);

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((m) => !m);
  }, []);

  const setVoiceName = useCallback(
    (nextVoice: VoicePreset) => {
      setVoiceNameState(nextVoice);
      if (connectionStateRef.current === 'connected') {
        stopVoiceSession();
      }
    },
    [stopVoiceSession]
  );

  const sendTextPrompt = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && connectionStateRef.current === 'connected') {
        appendTranscript('user', clean);
        ws.send(JSON.stringify({ type: 'text', text: clean }));
      } else {
        void startVoiceSession({ micEnabled: false, initialPrompt: clean });
      }
    },
    [appendTranscript, startVoiceSession]
  );

  const reportTrendHover = useCallback(
    (summary: string | null, speechText: string | null) => {
      if (hoverTimerRef.current) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }

      if (!summary || !speechText) {
        lastHoverKeyRef.current = '';
        setLastHoveredReadout(null);
        return;
      }

      if (summary === lastHoverKeyRef.current) return;
      lastHoverKeyRef.current = summary;

      hoverTimerRef.current = window.setTimeout(() => {
        const ws = wsRef.current;
        const isLive =
          ws && ws.readyState === WebSocket.OPEN && connectionStateRef.current === 'connected';

        if (isLive) {
          // If hover voice is enabled and Live is either idle or speaking a prior hover readout, update & narrate cleanly
          const shouldNarrate =
            hoverVoiceRef.current &&
            (!isModelSpeakingRef.current || liveHoverSpeakingRef.current);

          if (shouldNarrate && liveHoverSpeakingRef.current) {
            playerRef.current?.stopAll(setIsModelSpeaking);
          }

          if (shouldNarrate) {
            liveHoverSpeakingRef.current = true;
            setLastHoveredReadout(speechText);
          }

          ws.send(
            JSON.stringify({
              type: 'hover_trend',
              pointSummary: summary,
              narrate: shouldNarrate,
            })
          );
          return;
        }

        // Instant zero-setup SpeechSynthesis readout when user toggles Trend Hover Voice before connecting Live mic
        if (hoverVoiceRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          setLastHoveredReadout(speechText);
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(speechText);
          utter.rate = 1.08;
          utter.pitch = 1.0;
          utter.onend = () => {
            setLastHoveredReadout((cur) => (cur === speechText ? null : cur));
          };
          window.speechSynthesis.speak(utter);
        }
      }, 220);
    },
    []
  );

  const clearTranscripts = useCallback(() => {
    setTranscripts([]);
  }, []);

  const clearSubViewRequest = useCallback(() => {
    setSubViewRequest(null);
  }, []);

  const closeVoiceDialog = useCallback(() => {
    setIsDialogOpen(false);
  }, []);

  const openVoiceDialog = useCallback(
    (anchor: 'top' | 'bottom' = 'top', startListening = true) => {
      setDialogAnchor(anchor);
      setIsDialogOpen(true);
      if (
        startListening &&
        connectionStateRef.current !== 'connected' &&
        connectionStateRef.current !== 'connecting'
      ) {
        void startVoiceSession({ micEnabled: true });
      }
    },
    [startVoiceSession]
  );

  const toggleVoiceDialog = useCallback(
    (anchor: 'top' | 'bottom' = 'top') => {
      if (
        connectionStateRef.current !== 'connected' &&
        connectionStateRef.current !== 'connecting'
      ) {
        setDialogAnchor(anchor);
        setIsDialogOpen(true);
        void startVoiceSession({ micEnabled: true });
        return;
      }
      setDialogAnchor(anchor);
      setIsDialogOpen((prev) => !prev);
    },
    [startVoiceSession]
  );

  useEffect(() => {
    if (errorMessage) {
      setIsDialogOpen(true);
    }
  }, [errorMessage]);

  return (
    <VoiceContext.Provider
      value={{
        connectionState,
        hasMicActive,
        isMicMuted,
        isModelSpeaking,
        hoverVoiceEnabled,
        lastHoveredReadout,
        voiceName,
        errorMessage,
        transcripts,
        startVoiceSession,
        stopVoiceSession,
        toggleMicMute,
        setVoiceName,
        setHoverVoiceEnabled,
        sendTextPrompt,
        reportTrendHover,
        clearTranscripts,
        subViewRequest,
        clearSubViewRequest,
        isDialogOpen,
        dialogAnchor,
        openVoiceDialog,
        closeVoiceDialog,
        toggleVoiceDialog,
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
};
