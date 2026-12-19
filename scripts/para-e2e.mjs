// Run against a local build targeting https://exam.example.test/api. No real database or login is used.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PARA_PLAYWRIGHT || 'playwright-core');
const [build, output, mode] = process.argv.slice(2);
const practice = mode === 'practice' || mode === 'practice-check';
assert.ok(build && output);
process.env.NODE_ENV = 'test';
process.env.MADRASAH_AUTOMATED_TEST = 'true';
const { default: app } = await import('../server/src/app.js');
const { User } = await import('../server/src/models/User.js');
const { Teacher } = await import('../server/src/models/Teacher.js');
const { Student } = await import('../server/src/models/Student.js');
const { Parent } = await import('../server/src/models/Parent.js');
const { StudentGuardian } = await import('../server/src/models/StudentGuardian.js');
const { ParaTest } = await import('../server/src/models/ParaTest.js');
const { ParaCompletion } = await import('../server/src/models/ParaCompletion.js');
const { Notification, ParentNotification } = await import('../server/src/models/Notification.js');
const db = await MongoMemoryServer.create({
  binary: { version: '8.2.6' },
  instance: { ip: '127.0.0.1', launchTimeout: 120000 },
});
const pass = randomBytes(20).toString('hex') + 'Aa1!';
let server, browser, page;
const shot = async (name) => {
  await page.waitForTimeout(420);
  await page.screenshot({ path: path.join(output, name + '.png'), fullPage: true });
};
try {
  await mkdir(output, { recursive: true });
  assert.match(db.getUri(), /^mongodb:\/\/127\.0\.0\.1:/);
  await mongoose.connect(db.getUri());
  const users = {};
  for (const id of ['admin', 'teacher', 'examiner', 'parent', 'other']) {
    const role = { examiner: 'teacher', other: 'parent' }[id] || id;
    const name = {
      admin: 'Office',
      teacher: 'Qari Usman',
      examiner: 'Qari Hamid',
      parent: 'Family A',
      other: 'Family B',
    }[id];
    const email = id + '@example.test';
    const user = await User.create({ name, email, password: pass, role });
    if (role !== 'admin') {
      const Model = role === 'parent' ? Parent : Teacher;
      const profile = await Model.create({
        name,
        email,
        user: user._id,
        employeeId: id,
        isExaminer: id === 'examiner',
      });
      user.profileRef = profile._id;
      user.profileModel = Model.modelName;
      await user.save();
    }
    users[id] = user;
  }
  const students = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const [index, firstName] of ['Ali', 'Yusuf', 'Hassan'].entries()) {
    const student = await Student.create({
      firstName,
      lastName: 'Rahman',
      fatherName: 'Sample',
      admissionNumber: 'H-00' + (index + 1),
      assignedTeacher: users.teacher.profileRef,
    });
    students.push(student);
    if (!index)
      await StudentGuardian.create({
        parent: users.parent.profileRef,
        student: student._id,
        relation: 'Father',
        isPrimary: true,
      });
    const completion = await ParaCompletion.create({
      student: student._id,
      paraNumber: 7 + index,
      recordedBy: users.teacher.profileRef,
      className: 'Hifz A',
      completionDate: new Date(Date.now() - index * 86400000),
    });
    if (mode === 'before' || mode === 'race' || practice) {
      if (mode === 'before')
        await Student.updateOne({ _id: student._id }, { assignedTeacher: users.examiner.profileRef });
      const test = await ParaTest.create({
        student: student._id,
        paraCompletion: completion._id,
        examiner: users.examiner.profileRef,
        paraNumber: 7 + index,
        examDate: today,
      });
      await ParaCompletion.updateOne({ _id: completion._id }, { latestTest: test._id, status: 'scheduled' });
    }
  }
  const site = express();
  site.use('/api', (req, res, next) => {
    req.url = '/api' + req.url;
    app(req, res, next);
  });
  site.use(express.static(path.resolve(build)));
  site.get('*', (_req, res) => res.sendFile(path.resolve(build, 'index.html')));
  server = await new Promise((resolve) => {
    const s = site.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  let crossFamilyStatus;
  browser = await chromium.launch({
    channel: 'chrome',
    headless: mode !== 'practice',
    chromiumSandbox: true,
    args: ['--disable-background-networking'],
  });
  async function login(id) {
    const ctx = await browser.newContext({
      viewport: mode === 'practice' ? null : { width: 1440, height: 980 },
    });
    await ctx.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://exam.example.test' && url.pathname.startsWith('/api/')) {
        if (mode === 'race' && id === 'other' && url.pathname === '/api/para/center') {
          const denied = await route.fetch({ url: base + '/api/para/tests/student/' + students[0]._id });
          crossFamilyStatus = denied.status();
        }
        const response = await route.fetch({ url: base + url.pathname + url.search });
        return route.fulfill({
          response,
          headers: {
            ...response.headers(),
            'access-control-allow-origin': base,
            'access-control-allow-credentials': 'true',
          },
        });
      }
      if (
        [
          base,
          'https://cdn.jsdelivr.net',
          'https://fonts.googleapis.com',
          'https://fonts.gstatic.com',
        ].includes(url.origin)
      )
        return route.continue();
      return route.abort();
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    // Full navigations also load the application's external fonts and SweetAlert2.
    p.setDefaultNavigationTimeout(60000);
    p.on('pageerror', (err) => console.log('Page exception', err.name));
    await p.goto(base + '/login', { waitUntil: 'domcontentloaded' });
    await p.locator('input[type=email]').fill(users[id].email);
    await p.locator('input[type=password]').fill(pass);
    await p.locator('button[type=submit]').click();
    await p.waitForURL((u) => !u.pathname.startsWith('/login'));
    await p.goto(base + '/' + users[id].role + '/para', { waitUntil: 'domcontentloaded' });
    console.log('Signed in', id, 'Swal', await p.evaluate(() => !!window.Swal));
    return p;
  }
  const button = (name) => page.getByRole('button', { name, exact: true }).first();
  const click = async (name) => button(name).click();
  if (practice) {
    for (const role of ['admin', 'teacher', 'parent', 'examiner']) {
      page = await login(role);
      await page.locator('.pc').first().waitFor();
    }
    await page.bringToFront();
    await button('Start test').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Start test', exact: true }).count(), 3);
    console.log('Practice ready. Three scheduled exams, four separate Chrome sessions.');
    if (mode === 'practice') {
      console.log('Press Enter here to close practice and discard the temporary test database.');
      await new Promise((resolve) => {
        browser.once('disconnected', resolve);
        process.stdin.once('data', resolve);
      });
      process.stdin.pause();
    }
  } else if (mode === 'routes') {
    const source = await readFile(new URL('../client/src/App.jsx', import.meta.url), 'utf8');
    const paths = [...source.matchAll(/<Route path="(\/(?:admin|teacher|parent)[^"]*)"/g)].map(([, route]) =>
      route.replace(':id', String(students[0]._id)),
    );
    const failures = [];
    for (const role of ['admin', 'teacher', 'parent']) {
      page = await login(role);
      const routes = paths.filter((route) => route.split('/')[1] === role);
      assert.ok(routes.length > 10);
      let current;
      page.on('pageerror', (error) => failures.push([current, error.name]));
      page.on('response', (response) => {
        if (response.url().startsWith('https://exam.example.test/api/') && response.status() >= 400) {
          failures.push([current, response.status(), new URL(response.url()).pathname.split('/')[2]]);
        }
      });
      for (const route of routes) {
        current = route;
        const link = page.locator('a[href="' + route + '"]').first();
        if (await link.isVisible()) await link.click();
        else await page.goto(base + route, { waitUntil: 'domcontentloaded' });
        await page.waitForURL(base + route);
        await page.waitForFunction(() => document.querySelector('main')?.innerText.trim().length > 0);
        await page.waitForTimeout(300);
        await page.waitForLoadState('networkidle');
        assert.equal(new URL(page.url()).pathname, route);
        assert.ok((await page.locator('main').first().innerText()).trim());
      }
      console.log('Authenticated route checks', role, routes.length);
      for (const [path, code, api] of failures.filter(([path]) => routes.includes(path))) {
        console.log('Route issue', path.replace(/[a-f0-9]{24}/g, ':id'), code, api || '');
      }
      await page.context().close();
    }
    assert.deepEqual(failures, []);
    console.log('Route smoke checks passed', paths.length);
  } else if (mode === 'race') {
    page = await login('examiner');
    await click('Start test');
    await page.getByLabel('Marks awarded').fill('91');
    await click('Passed');
    await click('Save draft');
    await page.locator('.pc-sync.synced').waitFor();
    const first = page;
    page = await login('examiner');
    await click('Resume test');
    await page.locator('.pc-sync.synced').waitFor();
    const pair = [first, page];
    await Promise.all(pair.map((p) => p.getByRole('button', { name: 'Save & return' }).click()));
    const responses = pair.map((p) =>
      p.waitForResponse((r) => r.url().endsWith('/result') && r.request().method() === 'POST'),
    );
    await Promise.all(pair.map((p) => p.locator('.swal2-confirm').click()));
    const statuses = (await Promise.all(responses)).map((r) => r.status()).sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(await ParentNotification.countDocuments({ type: 'para_test_published' }), 1);
    assert.equal(await ParaTest.countDocuments({ status: 'completed' }), 1);
    console.log(
      'Concurrent browser publication returned 200 and 409. One result and one parent notification.',
    );
    page = await login('other');
    await page.locator('.pc .pc-stack select').first().waitFor();
    assert.equal(crossFamilyStatus, 403);
    console.log('Unlinked parent request rejected with 403.');
  } else if (mode === 'before') {
    page = await login('examiner');
    await button('Submit result').waitFor();
    await shot('queue');
    await click('Submit result');
    await shot('result');
    page = await login('parent');
    await page.getByText('Ali Rahman').first().waitFor();
    await shot('parent');
  } else {
    const checkWidth = async (label, width) => {
      const layout = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        viewport: innerWidth,
        clipped: [
          ...document.querySelectorAll(
            '.pc button,.pc label,.pc h2,.pc .pc-who,.pc .pc-counter,.pc select,.pc-card',
          ),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 4 && e.clientWidth > 0)
          .map((e) => e.className || e.tagName),
      }));
      if (layout.page > layout.viewport + 1 || layout.clipped.length)
        console.log('Layout warning', label, width, JSON.stringify(layout).slice(0, 180));
      assert.ok(layout.page <= layout.viewport + 1);
      assert.equal(layout.clipped.length, 0);
      if (label.startsWith('exam')) {
        assert.ok(
          await page.evaluate(() => {
            const area = document.querySelector('.pc-scroll').getBoundingClientRect();
            const footer = document.querySelector('.pc-actions').getBoundingClientRect();
            return area.bottom <= footer.top + 1 && area.height > 180;
          }),
        );
      }
    };
    const widths = async (label) => {
      for (const width of [320, 360, 375, 390, 430, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
        if (label.startsWith('exam')) await page.locator('.pc-scroll').evaluate((el) => (el.scrollTop = 0));
        await page.waitForTimeout(100);
        await checkWidth(label, width);
        if ([320, 390, 768, 1440].includes(width)) await shot(label + width);
      }
      await page.setViewportSize({ width: 1440, height: 980 });
      console.log(label, 'checked 9 widths');
    };
    const confirm = async (screenshot) => {
      const ok = page.locator('.swal2-confirm');
      await ok.waitFor();
      if (screenshot) await shot(screenshot);
      await ok.click();
      await page.locator('.swal2-popup:not(.swal2-toast)').waitFor({ state: 'hidden' });
    };
    const count = async (n) => page.locator('.pc-counter output').nth(n).innerText();
    const center = () => page.locator('.pc-student').first().waitFor();
    const pdf = async (key) => {
      await page.locator('.pc-report').waitFor();
      await page.evaluate(async () => await document.fonts.ready.then(() => true));
      await page.emulateMedia({ media: 'print' });
      await shot(key);
      const file = path.join(output, key + '.pdf');
      await page.pdf({ path: file, format: 'A4', printBackground: true, preferCSSPageSize: true });
      console.log('PDF', key, (await stat(file)).size);
      assert.ok((await stat(file)).size > 8000);
      await page.emulateMedia({ media: 'screen' });
    };
    page = await login('admin');
    await click('Completions');
    await center();
    await shot('pending');
    await click('Select eligible (up to 50)');
    await click('Assign examiner · 3');
    await page.locator('.pc-card select').first().selectOption({ index: 1 });
    await page.locator('input[type=time]').fill('09:00');
    await click('Review schedule');
    await button('Bulk assignment').waitFor();
    await shot('bulk');
    await click('Bulk assignment');
    await confirm();
    await click('Done');
    assert.equal(await ParaTest.countDocuments({ status: 'scheduled' }), 3);
    const adminPage = page;
    page = await login('examiner');
    await center();
    await widths('queue');
    if (mode === 'visual-after') {
      assert.equal(
        await page
          .locator('.pc-cards .pc-card')
          .first()
          .evaluate((el) => getComputedStyle(el).animationName),
        'pc-in',
      );
    }
    await click('Sound settings');
    await page.getByLabel('Sound effects').check();
    if (mode === 'visual-after') {
      await page.getByLabel('Volume').fill('25');
      assert.equal(await page.getByLabel('Volume').inputValue(), '25');
    }
    await shot('sound');
    await click('Sound settings');
    await page.evaluate(() => {
      window.sounds = [];
      const create = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const node = create.call(this);
        const start = node.start.bind(node);
        node.start = (...args) => {
          window.sounds.push(this.state);
          return start(...args);
        };
        return node;
      };
    });
    await click('Start test');
    await page.locator('.pc-counter').first().waitFor();
    assert.ok((await page.locator('.pc-person').innerText()).includes('Ali Rahman'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => {
      window.counterAnimations = 0;
      document.addEventListener('animationstart', (event) => {
        if (event.animationName === 'pc-number' && event.target.closest('.pc-counter')) {
          window.counterAnimations++;
        }
      });
    });
    await click('Start timer');
    for (let i = 0; i < 5; i++) await page.locator('.pc-add').nth(i).click();
    await page.locator('.pc-sync.synced').waitFor();
    for (let i = 0; i < 5; i++) assert.equal(await count(i), '1');
    assert.ok(await page.evaluate(() => window.counterAnimations >= 5));
    assert.equal(await page.evaluate(() => window.sounds.length), 0);
    await page
      .locator('.pc-add')
      .first()
      .evaluate((el) => {
        for (let i = 0; i < 14; i++) el.click();
      });
    assert.equal(await count(0), '15');
    await click('Undo');
    assert.equal(await count(0), '14');
    await click('Reset');
    await confirm();
    assert.equal(await count(0), '0');
    for (let i = 0; i < 5; i++) await page.locator('.pc-add').nth(i).click();
    await page.locator('.pc-add').first().click();
    await page.locator('.pc-counter').first().locator('button').first().click();
    await click('Good work');
    await click('Improve Tajweed');
    await page.getByLabel('Custom remarks').fill('Use a measured pace');
    await page.getByLabel('Marks awarded').fill('89');
    await click('Passed');
    await click('Pause');
    await click('Save draft');
    await page.locator('.pc-sync.synced').waitFor();
    assert.equal(await page.evaluate(() => window.sounds.length), 0);
    await widths('exam');
    await page.locator('.pc-chip').first().scrollIntoViewIfNeeded();
    await shot('quick-remarks');
    const primary = page;
    page = await login('examiner');
    await click('Resume test');
    await page.locator('.pc-counter').first().waitFor();
    const stale = page;
    page = primary;
    await page.getByLabel('Revision guidance').fill('Review at a steady pace');
    await click('Save draft');
    await page.locator('.pc-sync.synced').waitFor();
    page = stale;
    await page.locator('.pc-add').last().click();
    await click('Save draft');
    await page.locator('.pc-sync.conflict').waitFor();
    await shot('conflict');
    await stale.context().close();
    page = primary;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await click('Resume test');
    assert.equal(await count(0), '1');
    assert.equal(await page.getByLabel('Custom remarks').inputValue(), 'Use a measured pace');
    assert.equal(await page.getByLabel('Marks awarded').inputValue(), '89');
    assert.equal(await page.getByLabel('Revision guidance').inputValue(), 'Review at a steady pace');
    assert.equal(await count(4), '1');
    await page.evaluate(() => {
      window.sounds = [];
      const create = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const node = create.call(this);
        const start = node.start.bind(node);
        node.start = (...args) => {
          window.sounds.push(this.state);
          return start(...args);
        };
        return node;
      };
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      // Inspect the live audio graph without recording or changing system sound.
      const makeGain = AudioContext.prototype.createGain;
      window.peaks = [];
      AudioContext.prototype.createGain = function () {
        const gain = makeGain.call(this);
        const meter = this.createAnalyser();
        gain.connect(meter);
        const samples = new Float32Array(meter.fftSize);
        const i = window.peaks.push(0) - 1;
        let frames = 0;
        const sample = () => {
          meter.getFloatTimeDomainData(samples);
          window.peaks[i] = Math.max(window.peaks[i], ...samples);
          if (++frames < 30) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        return gain;
      };
    });
    await page.route('**/para/tests/*/result', (route) => route.abort('failed'), { times: 1 });
    if (mode === 'visual-after') {
      await click('Focus mode');
      await page.locator('.pc-focus').waitFor();
      await page.evaluate(() => {
        window.transitions = [];
        document.addEventListener('animationstart', (e) => window.transitions.push(e.animationName));
      });
    }
    await click('Save & next student');
    await confirm('confirmation');
    await page.locator('.pc-error').waitFor();
    await shot('network-retry');
    assert.equal(await page.evaluate(() => window.sounds.length), 1);
    assert.match(await page.locator('.pc-error').innerText(), /Save not confirmed/);
    assert.equal(await count(0), '1');
    assert.equal(await ParaTest.countDocuments({ status: 'completed' }), 0);
    await click('Save & next student');
    await confirm();
    await page.locator('.pc-person').filter({ hasText: 'Yusuf' }).waitFor();
    await shot('next');
    if (mode === 'visual-after') {
      const names = await page.evaluate(() => window.transitions);
      for (const name of ['pc-next-in', 'pc-check', 'pc-dialog-in']) assert.ok(names.includes(name), name);
      await click('Exit focus');
      await click('Sound settings');
      assert.equal(await page.getByLabel('Volume').inputValue(), '25');
      await click('Sound settings');
    }
    console.log('Oscillator starts after error/success', await page.evaluate(() => window.sounds));
    assert.deepEqual(await page.evaluate(() => window.sounds), ['running', 'running']);
    assert.ok(await page.evaluate(() => window.peaks.length === 2 && window.peaks.every((x) => x > 0)));
    console.log('Both audio signals produced nonzero samples');
    assert.equal(
      await ParentNotification.countDocuments({ recipient: users.parent._id, type: 'para_test_published' }),
      1,
    );
    assert.equal(
      await Notification.countDocuments({ recipient: users.teacher._id, type: 'para_test_published' }),
      1,
    );
    await click('Retest required');
    await click('Start timer');
    await page.getByLabel('Marks awarded').fill('65');
    await page.getByLabel('Reason for retest').fill('More fluent recitation');
    const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    await page.getByLabel('Suggested date').fill(tomorrow);
    await click('Weak portion');
    await page.getByLabel('Page or portion').fill('Opening section');
    await page.getByLabel('Revision instructions').fill('Read slowly');
    await page.locator('.pc-add').first().click();
    await page.locator('.pc-portion').scrollIntoViewIfNeeded();
    await shot('retest');
    await click('Save & return');
    await confirm();
    await center();
    assert.equal(await page.evaluate(() => window.sounds.length), 2);
    await click('Sound settings');
    await page.getByLabel('Sound effects').uncheck();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await click('Sound settings');
    assert.equal(await page.getByLabel('Sound effects').isChecked(), false);
    page = adminPage;
    await click('Refresh');
    const failed = page.locator('.pc-student').filter({ hasText: 'Yusuf' });
    await failed.getByRole('button', { name: 'Retest', exact: true }).click();
    assert.equal(await page.locator('.pc input[type=date]').inputValue(), tomorrow);
    await page.locator('.pc-card select').first().selectOption({ index: 1 });
    await click('Review schedule');
    await click('Assign examiner');
    await confirm('retest-confirm');
    await click('Done');
    page = await login('examiner');
    await center();
    await page
      .locator('.pc-student')
      .filter({ hasText: 'Yusuf' })
      .getByRole('button', { name: 'Start test' })
      .click();
    await page.locator('.pc-exam summary').first().click();
    await shot('previous');
    await page.getByLabel('Marks awarded').fill('93');
    await click('Passed');
    await click('Save & return');
    await confirm();
    await center();
    assert.equal(await ParaTest.countDocuments({ student: students[1]._id, status: 'completed' }), 2);
    page = await login('teacher');
    await click('Hifz progress');
    await page.locator('.pc-grid30').waitFor();
    await page.locator('.pc select').first().selectOption(String(students[1]._id));
    await page.locator('.pc-chart').first().waitFor();
    await shot('comparison');
    await page.goto(base + '/teacher/notifications');
    await page.getByText('A result is available in the Para Test Center.').first().waitFor();
    page = await login('examiner');
    await center();
    await click('Change theme');
    await page.evaluate(() => localStorage.setItem('mms_lang', 'ur'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await click('امتحان شروع کریں');
    await page.locator('[dir=rtl] .pc.night .pc-counter').first().waitFor();
    await widths('exam-rtl');
    assert.equal(
      await page
        .locator('.pc-counter output span')
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
      'none',
    );
    await page.locator('.pc-add').first().press('Enter');
    assert.equal(await count(0), '1');
    await page.locator('.pc-sync.synced').waitFor();
    console.log('Arabic-script input controls, keyboard and reduced motion passed');
    page = await login('parent');
    await page.locator('.pc-grid30').waitFor();
    assert.equal(await page.locator('.pc-grid30 button').count(), 30);
    if (mode === 'visual-after') {
      assert.equal(
        await page.locator('.pc progress').evaluate((el) => getComputedStyle(el).animationName),
        'pc-grow',
      );
    }
    assert.equal(await page.locator('.pc progress').getAttribute('value'), '1');
    assert.ok(!(await page.locator('.pc').innerText()).includes('Yusuf'));
    await shot('parent');
    await click('Student report');
    await page
      .getByText(/1 record$/, { exact: false })
      .first()
      .waitFor();
    await pdf('report-en');
    await click('Back');
    await click('Change theme');
    await page.evaluate(() => localStorage.setItem('mms_lang', 'ur'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[dir=rtl] .pc.night .pc-grid30').waitFor();
    await widths('urdu');
    await click('طالب علم کی رپورٹ');
    await pdf('report-ur');
    await page.goto(base + '/parent/notifications');
    await page.getByText('پارہ امتحان مرکز میں نتیجہ دیکھیں۔').first().waitFor();
    page = await login('other');
    await page.locator('.pc .pc-stack select').first().waitFor();
    assert.ok(!(await page.locator('.pc').innerText()).includes('Ali Rahman'));
    assert.equal(await page.locator('.pc-grid30').count(), 0);
    if (mode === 'visual-before' || mode === 'visual-after') {
      const { captureViews } = await import('./para-visual.mjs');
      await captureViews({
        login,
        student: String(students[1]._id),
        output,
        before: mode === 'visual-before',
      });
    }
    console.log('E2E passed');
  }
} catch (err) {
  console.error(
    err.name,
    err.message.replaceAll(pass, '[redacted]').split('\n').slice(0, 4).join(' ').slice(0, 320),
    err.stack
      ?.split('\n')
      .filter((l) => l.includes('para-e2e'))
      .slice(-2),
  );
  if (page) await shot('failure').catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.close();
  await mongoose.disconnect();
  await db.stop();
}
