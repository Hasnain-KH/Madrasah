import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

const widths = [320, 360, 390, 430, 768, 1024, 1440, 1920];

// Reuse authenticated, isolated fixtures created by the main browser workflow.
export async function captureViews({ login, student, output, before }) {
  const checks = [];
  for (const role of ['examiner', 'teacher', 'parent']) {
    const page = await login(role);
    const view = (width) => page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
    for (const lang of ['en', 'ur'])
      for (const dark of [false, true]) {
        const variant = lang + (dark ? '-dark' : '-light');
        await view(1440);
        await page.evaluate(
          ({ lang, dark }) => {
            localStorage.setItem('mms_lang', lang);
            localStorage.setItem('mms.exam.preferences', JSON.stringify({ dark }));
          },
          { lang, dark },
        );
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('.pc[aria-busy="false"]').waitFor();
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const capture = async (scene) => {
          for (const width of widths) {
            await view(width);
            await page.evaluate(() => {
              window.scrollTo({ top: 0, behavior: 'instant' });
              const scroll = document.querySelector('.pc-scroll');
              if (scroll) scroll.scrollTop = 0;
            });
            await page.waitForTimeout(135);
            // The drawer animates for 300 ms when the viewport crosses the desktop breakpoint.
            // Measure the final position and keep the same one-pixel acceptance threshold.
            await page.locator('aside').first().evaluate(async (el) => {
              await Promise.all(el.getAnimations().map((animation) => animation.finished));
            });
            const metrics = await page.evaluate((scene) => {
              const rect = (s) => document.querySelector(s)?.getBoundingClientRect();
              const scroll = rect('.pc-scroll'),
                footer = rect('.pc-actions');
              const counters = [...document.querySelectorAll('.pc-counter')];
              const visible = counters.filter((el) => {
                const { top, bottom } = el.getBoundingClientRect();
                return top >= scroll.top - 1 && bottom <= scroll.bottom + 1;
              }).length;
              const overflow = document.documentElement.scrollWidth - innerWidth;
              const cut = [
                ...document.querySelectorAll('.pc button,.pc .pc-counter,.pc h2,.pc-table,.swal2-popup'),
              ]
                .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 5)
                .map((el) => el.className);
              const dialog = rect('.swal2-popup');
              const accessible =
                !footer || (footer.bottom <= innerHeight + 1 && scroll.bottom <= footer.top + 1);
              return {
                visible,
                overflow,
                cut,
                accessible,
                dialogFits:
                  !dialog ||
                  (dialog.left >= 0 && dialog.right <= innerWidth + 1 && dialog.bottom <= innerHeight + 1),
              };
            }, scene);
            checks.push({ variant, scene, width, ...metrics });
            if (!before && width >= 1024 && scene !== 'focus') {
              const sidebar = await page.locator('aside').first().boundingBox();
              assert.ok(sidebar && Math.abs(sidebar.x - (lang === 'ur' ? width - sidebar.width : 0)) <= 1,
                JSON.stringify({variant, scene, width, sidebar}));
            }
            await page.screenshot({
              path: path.join(output, variant + '-' + scene + '-' + width + '.png'),
              fullPage: ['queue', 'history', 'parent'].includes(scene),
            });
            if (!before && ['focus', 'exam'].includes(scene)) {
              const last = page.locator('.pc-exam-grid button:visible').last();
              await last.scrollIntoViewIfNeeded();
              assert.ok(
                await last.evaluate(
                  (el) =>
                    el.getBoundingClientRect().bottom <=
                    document.querySelector('.pc-actions').getBoundingClientRect().top + 1,
                ),
              );
            }
          }
          await view(1440);
        };
        if (role === 'examiner') {
          const start = page.locator('.pc-student button.pc-primary').first();
          await start.waitFor();
          await capture('queue');
          await start.click();
          await page.locator('.pc-counter').last().waitFor();
          await capture('exam');
          if (!before) {
            const focus = page.locator('.pc-focus-toggle');
            await focus.click();
            await page.locator('.pc-focus').waitFor();
            await capture('focus');
            await page.locator('.pc-jump').click();
            assert.ok(
              await page
                .locator('.pc-exam-grid input[type=number]')
                .nth(1)
                .evaluate((el) => el === document.activeElement),
            );
            await focus.click();
            await page.locator('.pc-focus').waitFor({ state: 'detached' });
          }
          await page.locator('.pc-exam-grid input[type=number]').nth(1).fill('91');
          await page.locator('.pc-choice').first().click();
          await page.locator('.pc-sync.synced').waitFor();
          await page.locator('.pc-actions .pc-primary').click();
          await page.locator('.swal2-confirm').waitFor();
          await page.waitForTimeout(320);
          await capture('confirmation');
          await page.keyboard.press('Escape');
          await page.locator('.swal2-popup').waitFor({ state: 'hidden' });
          if (!before)
            await page.waitForFunction(() => document.activeElement?.matches('.pc-actions .pc-primary'));
        } else {
          if (role === 'teacher') {
            await page.locator('.pc-tabs button').nth(2).click();
            await page.locator('.pc-grid30').waitFor();
            await page.locator('.pc select').first().selectOption(student);
            await page.locator('.pc-chart').first().waitFor();
            if (!before) await page.getByText(/\+28/).first().waitFor();
          }
          await page.locator('.pc-record').first().waitFor();
          await capture(role === 'teacher' ? 'history' : 'parent');
        }
        console.log('Captured', role, variant);
      }
    await page.context().close();
  }
  await writeFile(path.join(output, 'layout.json'), JSON.stringify(checks, null, 2));
  const issues = checks.filter(
    (m) =>
      m.overflow > 1 ||
      m.cut.length ||
      !m.accessible ||
      !m.dialogFits ||
      (['exam', 'focus'].includes(m.scene) && m.width === 390 && m.visible !== 5),
  );
  console.log('Matrix', checks.length, 'issues', issues.length, JSON.stringify(issues.slice(0, 3)));
  if (!before) assert.equal(issues.length, 0);
}
