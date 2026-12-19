import { fireEvent, render, screen, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../context/I18nContext.jsx';
import Exam from './Exam.jsx';
import { Attempt, Progress, Report } from './History.jsx';
import { compatibleAttempts, mistakeTotal } from './core.js';
import { counter, elapsed, filterRows, score, tracker, undo, zero } from './core.js';
import { cue, unlock } from './feedback.js';
import * as feedback from './feedback.js';
import * as api from '../../api/client.js';

vi.mock('../../api/client.js', () => ({ patch: vi.fn(), post: vi.fn() }));
beforeEach(() => {
  // JSDOM has no scroll implementation. The browser suite exercises real scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window.Swal;
});

const student = { _id: 's', firstName: 'Sample', lastName: 'Student', admissionNumber: 'A1' };
const test = {
  _id: 't',
  paraNumber: 15,
  examiner: { name: 'Examiner' },
  attemptNumber: 1,
  student,
  status: 'scheduled',
  examDate: '2026-01-01',
};
const workspace = { student, revision: 2, history: [], passed: 3, examDate: test.examDate };
const renderEditor = (finish = vi.fn(), draft = null) =>
  render(
    <I18nProvider>
      <Exam test={test} workspace={{ ...workspace, draft }} position={1} remaining={2} finish={finish} />
    </I18nProvider>,
  );

it('keeps offline edits in memory, reconnects and stops on a newer server revision', async () => {
  const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
  api.patch.mockRejectedValueOnce({ response: { status: 409 } });
  renderEditor();
  fireEvent.click(screen.getByLabelText('Hifz mistakes +'));
  fireEvent.click(screen.getByText('Save draft'));
  expect(api.patch).not.toHaveBeenCalled();
  expect(screen.getByText(/Waiting to reconnect/)).toBeTruthy();
  online.mockReturnValue(true);
  fireEvent(window, new Event('online'));
  await screen.findByText(/Newer changes exist/);
  expect(screen.getByLabelText('Hifz mistakes').textContent).toBe('1');
  expect(screen.getByText('Save draft').disabled).toBe(true);
  expect(api.patch).toHaveBeenCalledOnce();
});

it('counts rapid input without negative values and supports a complete undo history', () => {
  let state = { counts: zero() };
  for (const key of Object.keys(state.counts)) {
    state = counter(state, key, -1);
    expect(state.counts[key]).toBe(0);
    for (let i = 0; i < 12; i++) state = counter(state, key, 1);
    expect(state.counts[key]).toBe(12);
    state = undo(state);
    expect(state.counts[key]).toBe(11);
  }
  expect(state.undo).toHaveLength(55);
  expect(counter({ counts: { hifz: 9999 } }, 'hifz', 1).counts.hifz).toBe(9999);
});

it('uses wall time, handles pauses, and never infers pass from marks', () => {
  expect(elapsed({ durationMs: 30, startedAt: 500 }, 3900)).toBe(3430);
  expect(elapsed({ durationMs: 700 }, 4700)).toBe(700);
  expect(score({ totalMarks: 80, obtainedMarks: 60 })).toBe('60/80 · 75%');
  renderEditor();
  fireEvent.change(screen.getByLabelText('Marks awarded'), { target: { value: '100' } });
  expect(screen.getByText('Passed').getAttribute('aria-pressed')).toBe('false');
});

it('tracks 30 non-sequential Paras, preserves a verified pass through a later schedule and filters by date', () => {
  const pass = { ...test, status: 'completed', result: 'pass' };
  const all = [
    pass,
    { ...test, attemptNumber: 2 },
    { ...pass, paraNumber: 30 },
    { ...pass, paraNumber: 18, result: 'fail' },
  ];
  const { grid, passed } = tracker(all, [{ paraNumber: 8 }]);
  expect(passed).toBe(2);
  expect(grid).toHaveLength(30);
  expect(grid[7].state).toBe('pending_exam');
  expect(grid[14]).toMatchObject({ passed: true, state: 'scheduled' });
  expect(grid[17].state).toBe('fail');
  expect(
    filterRows(all, { when: 'range', from: '2026-01-01', to: '2026-01-02', para: 30, state: 'pass' }),
  ).toHaveLength(1);
  expect(filterRows(all, { student: 'other' })).toHaveLength(0);
});

it('requires confirmation for reset and stores a debounced draft with the last values', async () => {
  window.Swal = {
    fire: vi.fn().mockResolvedValueOnce({ isConfirmed: false }).mockResolvedValueOnce({ isConfirmed: true }),
  };
  api.patch.mockResolvedValue({ revision: 3 });
  renderEditor();
  const add = screen.getByLabelText('Hifz mistakes +');
  fireEvent.click(add);
  fireEvent.click(screen.getByText('Reset'));
  await waitFor(() => expect(window.Swal.fire).toHaveBeenCalledOnce());
  expect(screen.getByLabelText('Hifz mistakes').textContent).toBe('1');
  fireEvent.click(screen.getByText('Reset'));
  await waitFor(() => expect(screen.getByLabelText('Hifz mistakes').textContent).toBe('0'));
  fireEvent.click(add);
  fireEvent.click(screen.getByText('Good work'));
  fireEvent.change(screen.getByLabelText('Custom remarks'), { target: { value: 'Practise' } });
  await waitFor(
    () =>
      expect(api.patch).toHaveBeenCalledWith(
        '/para/tests/t/draft',
        expect.objectContaining({
          revision: 2,
          data: expect.objectContaining({
            counts: { ...zero(), hifz: 1 },
            remarks: 'Practise',
            quickRemarks: ['good'],
          }),
        }),
      ),
    { timeout: 2500 },
  );
  expect(api.patch).toHaveBeenCalledOnce();
});

it('retains recovered values and the idempotency key until Save & Next succeeds', async () => {
  window.Swal = { fire: vi.fn().mockResolvedValue({ isConfirmed: true }) };
  vi.stubGlobal('crypto', { randomUUID: () => String(Math.random()) });
  api.post
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ...test, status: 'completed' });
  const finish = vi.fn();
  renderEditor(finish, {
    obtainedMarks: 87,
    remarks: 'Preserved',
    result: 'pass',
    counts: { ...zero(), hifz: 3 },
  });
  fireEvent.click(screen.getByText('Save & next student'));
  await screen.findByRole('alert');
  expect(finish).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Custom remarks').value).toBe('Preserved');
  expect(screen.getByLabelText('Hifz mistakes').textContent).toBe('3');
  fireEvent.click(screen.getByText('Save & next student'));
  await waitFor(() =>
    expect(finish).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }), true),
  );
  expect(api.post.mock.calls.at(-1)[1]).toEqual(api.post.mock.calls.at(-2)[1]);
});

it('keeps a running recitation silent on both an unconfirmed response and a confirmed retry', async () => {
  const sound = vi.spyOn(feedback, 'cue');
  const finish = vi.fn();
  window.Swal = { fire: vi.fn().mockResolvedValue({ isConfirmed: true }) };
  api.post
    .mockResolvedValueOnce({ ...test, _id: 'different', status: 'completed', message: 'internal detail' })
    .mockResolvedValueOnce({ ...test, status: 'completed' });
  renderEditor(finish, { obtainedMarks: 92, counts: zero(), result: 'pass' });
  fireEvent.click(screen.getByLabelText('Start timer'));
  fireEvent.click(screen.getByText('Save & next student'));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toMatch(/Save not confirmed/);
  expect(document.body.textContent).not.toContain('internal detail');
  expect(finish).not.toHaveBeenCalled();
  expect(sound).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Save & next student'));
  await waitFor(() => expect(finish).toHaveBeenCalledOnce());
  expect(sound).not.toHaveBeenCalled();
  expect(api.post.mock.calls.at(-1)[1]).toEqual(api.post.mock.calls.at(-2)[1]);
});

it('renders Urdu progress without inventing missing historic counter values', () => {
  localStorage.setItem('mms_lang', 'ur');
  render(
    <I18nProvider>
      <Progress
        student={student}
        tests={[{ ...test, status: 'completed', result: 'pass' }]}
        completions={[]}
        openReport={() => {}}
      />
    </I18nProvider>,
  );
  expect(document.documentElement.dir).toBe('rtl');
  expect(screen.getByText(/معلومات دستیاب نہیں/)).toBeTruthy();
});

it('keeps sound muted by default and separates success and error without overlap', () => {
  const ramp = vi.fn(),
    start = vi.fn();
  const audio = {
    state: 'running',
    currentTime: 1,
    destination: {},
    createGain: () => ({
      connect: vi.fn(),
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
    }),
    createOscillator: () => ({
      start,
      connect: vi.fn(),
      stop: vi.fn(),
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: ramp },
    }),
  };
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        return audio;
      }
    },
  );
  unlock();
  cue();
  expect(start).not.toHaveBeenCalled();
  localStorage.setItem('mms.exam.preferences', JSON.stringify({ sound: true }));
  unlock();
  cue();
  cue();
  expect(start).toHaveBeenCalledOnce();
  audio.currentTime = 2;
  cue(false);
  expect(ramp.mock.calls.map((call) => call[0])).toEqual([659.25, 246.94]);
  localStorage.setItem('mms.exam.preferences', JSON.stringify({ sound: false }));
  audio.currentTime = 3;
  cue();
  cue(false);
  expect(start).toHaveBeenCalledTimes(2);
  localStorage.setItem('mms.exam.preferences', JSON.stringify({ sound: true }));
  cue('warning');
  expect(start).toHaveBeenCalledTimes(2);
  localStorage.setItem('mms.exam.preferences', JSON.stringify({ sound: true, warning: true }));
  cue('warning');
  cue();
  expect(start).toHaveBeenCalledTimes(3);
  expect(ramp.mock.calls.at(-1)[0]).toBe(349.23);
});

it('only compares equivalent attempts without manufacturing legacy scores or counts', () => {
  const older = {
    ...test,
    paraCompletion: 'c',
    obtainedMarks: 65,
    totalMarks: 100,
    status: 'completed',
    result: 'fail',
    counts: { ...zero(), hifz: 4 },
  };
  const newer = {
    ...older,
    _id: 'new',
    attemptNumber: 2,
    obtainedMarks: 93,
    result: 'pass',
    counts: { ...zero(), hifz: 1, luqma: 1 },
  };
  expect(compatibleAttempts(newer, older)).toBe(true);
  for (const patch of [
    { totalMarks: 120 },
    { student: 'other' },
    { paraCompletion: 'other' },
    { paraNumber: 2 },
    { obtainedMarks: null },
    { status: 'cancelled' },
    { attemptNumber: 2 },
  ]) {
    expect(compatibleAttempts(newer, { ...older, ...patch })).toBe(false);
  }
  expect(mistakeTotal({ ...older, counts: { hifz: 3 } })).toBeNull();
  render(
    <I18nProvider>
      <Attempt test={newer} previous={older} />
    </I18nProvider>,
  );
  expect(screen.getByText('+28', { selector: 'bdi' })).toBeTruthy();
  expect(screen.getByText('3 fewer')).toBeTruthy();
  expect(screen.getByText('1 more')).toBeTruthy();
  expect(screen.getByRole('table').textContent).toContain('65/100');
});

it('uses supplied branding and keeps historic remarks verbatim in the Urdu report', () => {
  localStorage.setItem('mms_lang', 'ur');
  const remarks = 'Practise  slowly\nدو بار';
  render(
    <I18nProvider>
      <Report
        school={{ name: 'Test fixture', logo: 'https://example.test/institution.png' }}
        tests={[{ ...test, status: 'completed', remarks }]}
      />
    </I18nProvider>,
  );
  expect(screen.getByText('Test fixture')).toBeTruthy();
  expect(document.querySelector('.pc-brand img').getAttribute('src')).toBe(
    'https://example.test/institution.png',
  );
  expect(document.querySelector('.pc-notes p').textContent).toBe(remarks);
});

it('keeps the existing draft and values when examining the compact details', () => {
  renderEditor();
  fireEvent.click(screen.getByLabelText('Luqma +'));
  expect(screen.getByRole('button', { name: 'Details' }).getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(document.getElementById('pc-info').hidden).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.getByLabelText('Luqma').textContent).toBe('1');
});
