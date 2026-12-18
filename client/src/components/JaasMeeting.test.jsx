import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import JaasMeeting from './JaasMeeting.jsx';

vi.mock('../context/I18nContext.jsx', () => ({
  useI18n: () => ({
    t: (key) => ({
      meetingLoading: 'meetingLoading',
      meetingConnecting: 'meetingConnecting',
      meetingEnded: 'meetingEnded',
      meetingLoadError: 'meetingLoadError',
      meetingConnectionError: 'meetingConnectionError',
      meetingCameraError: 'meetingCameraError',
      meetingMicrophoneError: 'meetingMicrophoneError',
      retry: 'retry',
    }[key] || key),
  }),
}));

let appCounter = 1;
let scripts;
let instances;

function appId() {
  const suffix = String(appCounter++).padStart(32, '0');
  return `vpaas-magic-cookie-${suffix}`;
}

function mockApi(domain, options) {
  const listeners = {};
  const api = {
    addListener: vi.fn((event, handler) => { listeners[event] = handler; }),
    removeListener: vi.fn(),
    dispose: vi.fn(),
    emit: (event, payload) => listeners[event]?.(payload),
  };
  instances.push({ domain, options, api });
  return api;
}

function prepareScriptLoader(loadScript) {
  vi.spyOn(document.head, 'appendChild').mockImplementation((script) => {
    if (script instanceof HTMLScriptElement) {
      scripts.push(script);
      loadScript(script, scripts.length);
      return script;
    }
    return HTMLElement.prototype.appendChild.call(document.head, script);
  });
}

function meeting(props = {}) {
  return {
    appId: appId(),
    roomName: 'mms-0123456789abcdef0123456789abcdef',
    token: 'synthetic-short-lived-token',
    language: 'ur',
    ...props,
  };
}

beforeEach(() => {
  scripts = [];
  instances = [];
  delete window.JitsiMeetExternalAPI;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.JitsiMeetExternalAPI;
});

describe('JaaS meeting lifecycle', () => {
  it('loads one official script in StrictMode, creates the exact room iframe, and disposes it on exit', async () => {
    prepareScriptLoader((script) => {
      setTimeout(() => {
        window.JitsiMeetExternalAPI = mockApi;
        script.onload();
      }, 0);
    });

    const props = meeting();
    const view = render(<StrictMode><JaasMeeting {...props} /></StrictMode>);
    expect(screen.getByText('meetingLoading')).toBeTruthy();

    await waitFor(() => expect(instances).toHaveLength(1));
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toBe(`https://8x8.vc/${props.appId}/external_api.js`);
    expect(instances[0].domain).toBe('8x8.vc');
    expect(instances[0].options).toEqual(expect.objectContaining({
      roomName: props.roomName,
      jwt: props.token,
      lang: 'ur',
      width: '100%',
      height: '100%',
    }));

    act(() => instances[0].api.emit('videoConferenceJoined'));
    await waitFor(() => expect(screen.queryByText('meetingConnecting')).toBeNull());
    act(() => instances[0].api.emit('videoConferenceLeft'));
    expect(screen.getByText('meetingEnded')).toBeTruthy();

    view.unmount();
    expect(instances[0].api.dispose).toHaveBeenCalledTimes(1);
    expect(instances[0].api.removeListener).toHaveBeenCalled();
  });

  it('shows script, connection, and device errors and allows retry', async () => {
    prepareScriptLoader((script, number) => {
      setTimeout(() => {
        if (number === 1) {
          script.onerror();
          return;
        }
        window.JitsiMeetExternalAPI = mockApi;
        script.onload();
      }, 0);
    });

    render(<JaasMeeting {...meeting()} />);
    expect(await screen.findByText('meetingLoadError')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    await waitFor(() => expect(instances).toHaveLength(1));

    act(() => instances[0].api.emit('cameraError'));
    expect(screen.getByText('meetingCameraError')).toBeTruthy();
    act(() => instances[0].api.emit('micError'));
    expect(screen.getByText('meetingMicrophoneError')).toBeTruthy();
    act(() => instances[0].api.emit('connectionFailed'));
    expect(screen.getByText('meetingConnectionError')).toBeTruthy();
    expect(instances[0].api.dispose).toHaveBeenCalledTimes(1);
    expect(instances[0].api.removeListener).toHaveBeenCalledTimes(instances[0].api.addListener.mock.calls.length);
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    await waitFor(() => expect(instances).toHaveLength(2));
    act(() => instances[1].api.emit('readyToClose'));
    expect(screen.getByText('meetingEnded')).toBeTruthy();
    expect(instances[1].api.dispose).toHaveBeenCalledTimes(1);
  });

  it('keeps recoverable calls open and renews expired access after a fatal provider error', async () => {
    window.JitsiMeetExternalAPI = mockApi;
    const onRenew = vi.fn();
    render(<JaasMeeting {...meeting()} expiresAt={new Date(0).toISOString()} onRenew={onRenew} />);
    await waitFor(() => expect(instances).toHaveLength(1));
    const { api } = instances[0];
    act(() => api.emit('errorOccurred', { type: 'CONNECTION', isFatal: false }));
    expect(api.dispose).not.toHaveBeenCalled();
    act(() => api.emit('errorOccurred', { type: 'CONFERENCE', isFatal: true, message: 'private details' }));
    expect(screen.queryByText('private details')).toBeNull();
    expect(screen.getByText('meetingConnectionError')).toBeTruthy();
    expect(api.dispose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(instances).toHaveLength(1);
  });

  it('does not create an iframe after closing while the API script is loading', async () => {
    prepareScriptLoader(() => {});
    const view = render(<StrictMode><JaasMeeting {...meeting()} /></StrictMode>);
    expect(scripts).toHaveLength(1);
    view.unmount();
    window.JitsiMeetExternalAPI = mockApi;
    await act(async () => { scripts[0].onload(); });
    expect(instances).toHaveLength(0);
  });
});
