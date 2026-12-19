import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../../api/client.js';
import { elapsed, zero } from './core.js';

export function initial(data) {
  return {
    totalMarks: 100,
    performanceRating: 4,
    quickRemarks: [],
    counts: zero(),
    weakPortions: [],
    durationMs: 0,
    ...data,
  };
}

export function clean(data) {
  const { undo, ...body } = data;
  if (!body.suggestedDate) delete body.suggestedDate;
  return body;
}

// At most one write in flight per editor. Every write checks the revision
// received from the server. Stale tabs must explicitly reload.
export function useDraft(test, workspace) {
  const [data, update] = useState(() => initial(workspace.draft));
  const [status, setStatus] = useState(workspace.draft ? 'synced' : 'fresh');
  const [online, connect] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const current = useRef(data);
  const persisted = useRef(data);
  const revision = useRef(workspace.revision);
  const blocked = useRef(false);
  const inFlight = useRef(null);
  const publishing = useRef(false);
  const pending = useRef(null);
  const alive = useRef(true);
  const set = useCallback((patch) => {
    if (publishing.current) return;
    const next = typeof patch === 'function' ? patch(current.current) : { ...current.current, ...patch };
    if (current.current === next) return;
    current.current = next;
    update(next);
    if (!blocked.current) setStatus('dirty');
  }, []);
  const save = useCallback(
    async (discard = false, explicit = false) => {
      while (inFlight.current) await inFlight.current;
      if (blocked.current || publishing.current || !alive.current) return false;
      const snapshot = current.current;
      if (!discard && snapshot === persisted.current && !(explicit && !workspace.draft && !revision.current))
        return true;
      if (!navigator.onLine) {
        connect(false);
        return false;
      }
      setStatus('saving');
      const job = api
        .patch('/para/tests/' + test._id + '/draft', {
          revision: revision.current,
          data: discard ? null : clean(snapshot),
        })
        .then((reply) => {
          revision.current = reply.revision;
          if (pending.current?.snapshot === snapshot) pending.current.body.revision = reply.revision;
          persisted.current = snapshot;
          if (alive.current) setStatus(current.current === snapshot ? 'synced' : 'dirty');
          return true;
        })
        .catch((e) => {
          blocked.current = e.response?.status === 409;
          if (alive.current) setStatus(blocked.current ? 'conflict' : 'error');
          return false;
        })
        .finally(() => {
          inFlight.current = null;
        });
      inFlight.current = job;
      return job;
    },
    [test._id, workspace.draft],
  );

  useEffect(() => {
    alive.current = true;
    const unload = (e) => {
      if (current.current !== persisted.current || publishing.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const visibility = () => {
      if (document.hidden && !publishing.current) save();
    };
    const sync = () => {
      connect(navigator.onLine);
      if (navigator.onLine && current.current !== persisted.current && !pending.current) save();
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      alive.current = false;
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, [save]);
  useEffect(() => {
    if (
      !online ||
      busy ||
      blocked.current ||
      data === persisted.current ||
      pending.current?.snapshot === data
    )
      return;
    const handle = setTimeout(() => save(), 850);
    return () => clearTimeout(handle);
  }, [data, online, busy, save]);

  async function submit() {
    if (publishing.current || blocked.current) return null;
    publishing.current = true;
    setBusy(true);
    try {
      while (inFlight.current) await inFlight.current;
      if (blocked.current) return null;
      const snapshot = current.current;
      const { startedAt, ...body } = clean(snapshot);
      // Reuse the exact body after an ambiguous transport failure.
      if (!pending.current || pending.current.snapshot !== snapshot) {
        pending.current = {
          snapshot,
          body: {
            ...body,
            durationMs: elapsed(snapshot),
            revision: revision.current,
            submissionId: crypto.randomUUID(),
          },
        };
      }
      const result = await api.post('/para/tests/' + test._id + '/result', pending.current.body);
      if (result?._id !== test._id || result.status !== 'completed') {
        throw new Error('Result not confirmed');
      }
      persisted.current = snapshot;
      return result;
    } catch (e) {
      if (e.response?.status === 409) {
        blocked.current = true;
        setStatus('conflict');
      } else if (e.response && e.response.status < 500) pending.current = null;
      throw e;
    } finally {
      publishing.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return {
    data,
    set,
    status: !online ? 'offline' : status,
    busy,
    save,
    submit,
    dirty: current.current !== persisted.current,
  };
}
