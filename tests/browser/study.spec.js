import { expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

async function loadFont(page) {
  await page.evaluate(async () => {
    const fonts = await document.fonts.load('30px EduKai', '情ㄅ˙');
    if (!fonts.length || fonts.every(font => font.status !== 'loaded')) throw new Error('EduKai failed to load');
    await document.fonts.ready;
  });
}

test('lesson navigation, filters, self-quiz and mobile cards', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('main .study-card')).toHaveCount(19);
  await page.getByRole('button', { name: '認讀字', exact: true }).click();
  await expect(page.locator('main .study-card')).toHaveCount(1);
  await expect(page.locator('main .card-letter [role=img]')).toHaveAttribute('aria-label', '藏 ㄘㄤˊ');
  await page.getByRole('button', { name: '第五課' }).click();
  await expect(page.getByText('這一課沒有認讀字。')).toBeVisible();
  await page.getByRole('button', { name: '全部', exact: true }).click();
  await page.getByRole('button', { name: '單字大卡' }).click();
  await expect(page.locator('main .study-card')).toHaveCount(1);
  await page.getByRole('button', { name: /下一字/ }).click();
  await expect(page.locator('main .card-letter [role=img]')).toHaveAttribute('aria-label', '睛 ㄐㄧㄥ');
  await page.getByRole('combobox', { name: '自我測驗' }).selectOption('char');
  await expect(page.locator('main .card-letter [role=img]')).toHaveAttribute('aria-label', 'ㄐㄧㄥ');
  await expect(page.locator('main .study-card')).not.toContainText('睛');
  await page.getByRole('combobox', { name: '自我測驗' }).selectOption('zhuyin');
  await expect(page.locator('main .card-letter [role=img]')).toHaveAttribute('aria-label', '睛');
  await page.goto('/');
  await loadFont(page);
  await page.screenshot({ path: info.outputPath('student-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
  const lessonRail = await page.getByRole('navigation', { name: '課次目錄' }).evaluate(rail => ({
    scrollWidth: rail.scrollWidth, width: rail.clientWidth, first: rail.firstElementChild.clientWidth,
  }));
  expect(lessonRail.scrollWidth).toBeGreaterThan(lessonRail.width);
  expect(lessonRail.first).toBeGreaterThan(55);
  await page.screenshot({ path: info.outputPath('student-mobile.png') });
});

test('five tones position vertically and preserve font in the A4 book', async ({ page }, info) => {
  await page.goto('/?print=1&scope=all');
  await page.emulateMedia({ media: 'print' });
  await loadFont(page);
  const sheets = page.locator('.print-page');
  await expect(sheets).toHaveCount(36);
  await expect(page.locator('.print-page .study-card')).toHaveCount(230);
  for (const count of await sheets.evaluateAll(pages => pages.map(page => page.querySelectorAll('.study-card').length))) {
    expect(count).toBeGreaterThanOrEqual(6);
    expect(count).toBeLessThanOrEqual(8);
  }
  for (const label of ['溜 ㄌㄧㄡ', '情 ㄑㄧㄥˊ', '傘 ㄙㄢˇ', '候 ㄏㄡˋ', '啦 ˙ㄌㄚ']) {
    const geometry = await page.getByRole('img', { name: label, exact: true }).evaluate(element => {
      const box = selector => {
        const rect = element.querySelector(selector)?.getBoundingClientRect();
        return rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null;
      };
      return { han: box('.han'), first: box('.phoneme:first-child'), last: box('.phoneme:last-child'), tone: box('.tone') };
    });
    const { han, first, last, tone } = geometry;
    expect(first.x).toBeGreaterThan(han.x + han.w);
    expect(last.y).toBeGreaterThan(first.y);
    if (label.startsWith('溜')) expect(tone).toBeNull();
    else if (label.startsWith('啦')) {
      expect(tone.y).toBeLessThan(first.y);
      expect(Math.abs(tone.x + tone.w / 2 - (first.x + first.w / 2))).toBeLessThan(1);
    } else {
      expect(tone.x).toBeGreaterThan(last.x + last.w / 2);
      expect(tone.y).toBeLessThan(last.y);
    }
  }
  await page.pdf({ path: info.outputPath('full-semester.pdf'), preferCSSPageSize: true, printBackground: true });
  await page.goto('/?print=1&lesson=3&grid=0&inline=1');
  await page.emulateMedia({ media: 'print' });
  await loadFont(page);
  await expect(sheets).toHaveCount(3);
  await expect(sheets.locator('.han.practice')).toHaveCount(0);
  await expect(sheets.locator('.examples .zhuyin-char').first()).toBeVisible();
  await page.pdf({ path: info.outputPath('lesson-three-annotated.pdf'), preferCSSPageSize: true, printBackground: true });
});

function zip(name, path, xml) {
  return { name, mimeType: 'application/zip', buffer: Buffer.from(zipSync({ [path]: strToU8(xml) })) };
}

const table = [['課次', '習寫字', '認讀字'], ['第一課', '情傳', '藏']];
const fixtures = [
  { name: 'test.csv', mimeType: 'text/csv', buffer: Buffer.from('課次,習寫字,認讀字\n第一課,"情\n傳",藏\n') },
  zip('test.docx', 'word/document.xml',
    `<w:document xmlns:w="urn:word"><w:body><w:tbl>${table.map(row => '<w:tr>' +
      row.map(cell => `<w:tc><w:p><w:r><w:t>${cell}</w:t></w:r></w:p></w:tc>`).join('') + '</w:tr>').join('')}</w:tbl></w:body></w:document>`),
  zip('test.xlsx', 'xl/worksheets/sheet1.xml',
    `<worksheet xmlns="urn:sheet"><sheetData>${table.map((row, index) => '<row>' +
      row.map((cell, col) => `<c t="inlineStr" r="${'ABC'[col]}${index + 1}"><is><t>${cell}</t></is></c>`).join('') + '</row>').join('')}</sheetData></worksheet>`),
];

for (const file of fixtures) {
  test(`imports ${file.name} and saves teacher approval`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '教材管理' }).click();
    await page.getByText('匯入生字表', { exact: true }).click();
    await page.locator('input[type=file]').setInputFiles(file);
    await page.getByRole('button', { name: '預覽匯入' }).click();
    await expect(page.getByText('找到 1 課、3 字。')).toBeVisible();
    await page.getByRole('button', { name: '套用並取代目前教材' }).click();
    const card = page.locator('.editable').filter({ has: page.getByRole('img', { name: '傳 ㄔㄨㄢˊ' }) });
    await expect(card.getByText('破音字')).toBeVisible();
    await card.getByRole('button', { name: '確認校對' }).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: '教材管理' }).click();
    await page.getByLabel('只顯示待校對').uncheck();
    await expect(card.getByText('已校對')).toBeVisible();
  });
}

test('converts and parses the original Word DOC', async ({ page }) => {
  const filePath = process.env.STUDY_SOURCE_DOC;
  test.skip(!filePath, 'The original Word file is kept in the local workspace.');
  await page.goto('/');
  await page.getByRole('button', { name: '教材管理' }).click();
  await page.getByText('匯入生字表', { exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(filePath);
  await page.getByRole('button', { name: '預覽匯入' }).click();
  await expect(page.getByText('找到 12 課、230 字。')).toBeVisible({ timeout: 35_000 });
});

test('batch suggestions fill missing fields and still require teacher approval', async ({ page }) => {
  await page.route('**/api/generate', async route => {
    const { entries } = route.request().postDataJSON();
    expect(entries).toHaveLength(1);
    expect(entries[0].candidateReadings).toContain('ㄔㄨㄢˊ');
    await route.fulfill({ json: { entries: [{
      id: entries[0].id, reading: 'ㄔㄨㄢˊ', words: ['傳球', '傳話'],
      sentence: '體育課上，老師教我們怎麼【傳球】。',
    }] } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '教材管理' }).click();
  await page.getByText('匯入生字表', { exact: true }).click();
  await page.getByLabel('學期名稱').fill('練習字表');
  await page.locator('input[type=file]').setInputFiles({
    name: 'draft.csv', mimeType: 'text/csv', buffer: Buffer.from('課次,習寫字,認讀字\n第一課,傳,\n'),
  });
  await page.getByRole('button', { name: '預覽匯入' }).click();
  await page.getByRole('button', { name: '套用並取代目前教材' }).click();
  await page.getByText('批次生成缺漏內容', { exact: true }).click();
  await page.getByRole('button', { name: /生成目前課次缺漏/ }).click();
  await expect(page.getByRole('status')).toContainText('已儲存 1／1');
  const card = page.locator('.editable').filter({ has: page.getByRole('img', { name: '傳 ㄔㄨㄢˊ' }) });
  await expect(card.getByLabel('造詞')).toHaveValue('傳球、傳話');
  await expect(card.getByText('待校對', { exact: true })).toBeVisible();
});

test('print settings prepare one lesson or the semester', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '列印學習單' }).click();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await modal.getByLabel('整學期 · 12 課').check();
  await modal.getByLabel('顯示十字練習格').uncheck();
  await expect(page.locator('.print-page .study-card')).toHaveCount(230);
  await expect(page.locator('.print-page .han.practice')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
});
