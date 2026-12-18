import { useEffect, useRef, useState } from 'react';
import { AlertCircle, LoaderCircle, RefreshCw, VideoOff } from 'lucide-react';
import { useI18n } from '../context/I18nContext.jsx';

let scriptPromise = null;
let scriptUrl = null;

function loadJaasScript(appId) {
  if (window.JitsiMeetExternalAPI) return Promise.resolve();
  const url = `https://8x8.vc/${encodeURIComponent(appId)}/external_api.js`;
  if (scriptPromise && scriptUrl === url) return scriptPromise;

  scriptUrl = url;
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.onload = () => {
      if (window.JitsiMeetExternalAPI) resolve();
      else {
        script.remove();
        reject(new Error('JaaS API unavailable'));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('JaaS API failed to load'));
    };
    document.head.appendChild(script);
  }).catch((error) => {
    scriptPromise = null;
    scriptUrl = null;
    throw error;
  });
  return scriptPromise;
}

export default function JaasMeeting({ appId, roomName, token, language, expiresAt, onRenew }) {
  const { t } = useI18n();
  const mountRef = useRef(null);
  const apiRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const listeners = [];
    setStatus('loading');
    setError('');

    const cleanup = () => {
      if (!apiRef.current) return;
      for (const [event, handler] of listeners) {
        apiRef.current.removeListener(event, handler);
      }
      const api = apiRef.current;
      apiRef.current = null;
      api.dispose();
    };

    loadJaasScript(appId)
      .then(() => {
        if (!active || !mountRef.current) return;
        cleanup();
        const api = new window.JitsiMeetExternalAPI('8x8.vc', {
          roomName,
          jwt: token,
          parentNode: mountRef.current,
          width: '100%',
          height: '100%',
          lang: language === 'ur' ? 'ur' : 'en',
        });
        apiRef.current = api;

        const listen = (event, handler) => {
          listeners.push([event, handler]);
          api.addListener(event, handler);
        };
        listen('videoConferenceJoined', () => {
          if (active) {
            setError('');
            setStatus('connected');
          }
        });
        const endMeeting = () => {
          if (!active) return;
          cleanup();
          setError('');
          setStatus('ended');
        };
        listen('videoConferenceLeft', endMeeting);
        listen('readyToClose', endMeeting);
        const connectionFailed = () => {
          if (!active) return;
          cleanup();
          setError('meetingConnectionError');
          setStatus('error');
        };
        listen('connectionFailed', connectionFailed);
        listen('errorOccurred', (event) => {
          // Keep recoverable calls alive and never display provider diagnostics.
          if (event?.isFatal) connectionFailed();
        });
        listen('cameraError', () => {
          if (active) setError('meetingCameraError');
        });
        listen('micError', () => {
          if (active) setError('meetingMicrophoneError');
        });
        setStatus('connecting');
      })
      .catch(() => {
        if (active) {
          cleanup();
          setError('meetingLoadError');
          setStatus('error');
        }
      });

    return () => {
      active = false;
      cleanup();
    };
  }, [appId, language, retry, roomName, token]);

  const retryMeeting = () => {
    // Recheck permissions before reconnecting with an expired or nearly expired JWT.
    if (onRenew && Date.parse(expiresAt) <= Date.now() + 5000) {
      onRenew();
      return;
    }
    setRetry((value) => value + 1);
  };

  return (
    <div className="relative h-[70vh] min-h-[380px] max-h-[820px] w-full overflow-hidden rounded-xl bg-slate-950 sm:min-h-[480px]">
      <div ref={mountRef} className="absolute inset-0" />
      {status === 'loading' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950 text-white">
          <LoaderCircle className="h-8 w-8 animate-spin" />
          <p className="text-sm">{t('meetingLoading')}</p>
        </div>
      )}
      {status === 'connecting' && (
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-lg bg-slate-950/80 px-3 py-2 text-xs text-white">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {t('meetingConnecting')}
        </div>
      )}
      {status === 'ended' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950 text-center text-white">
          <VideoOff className="h-8 w-8" />
          <p className="font-semibold">{t('meetingEnded')}</p>
        </div>
      )}
      {error && (
        <div className="absolute inset-x-3 bottom-3 z-10 rounded-xl border border-rose-200 bg-white p-3 shadow-lg sm:inset-x-5 sm:bottom-5 sm:p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-rose-800">{t(error)}</p>
              <button
                type="button"
                className="btn-secondary btn-sm mt-3"
                onClick={retryMeeting}
              >
                <RefreshCw className="h-3.5 w-3.5" /> {t('retry')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
