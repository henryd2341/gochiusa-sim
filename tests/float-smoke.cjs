const assert = require('node:assert/strict');

// Pass a Playwright page with the packaged card open in a disposable chat: this adds two test messages.
module.exports = async function checkFloat(page) {
  const hud = page.getByRole('complementary', { name: '小镇悬浮窗' });
  assert.equal(await hud.count(), 1);
  assert.equal(await hud.locator('details[open]').count(), 0);
  const original = await hud.elementHandle();
  const state = {
    世界: {
      当前地点: 'Rabbit House',
      当前时间: '09:10',
      当前天气: '晴',
      当前季节: '春',
      近期事务: { 开店: '研磨咖啡豆' },
    },
    店铺人气: { 'Rabbit House': 21, 甘兔庵: 0, 'Fleur de Lapin': 80, 'Bright Bunny': 100 },
  };
  async function append() {
    await page.evaluate(
      stat_data => TavernHelper.createChatMessages([{ role: 'assistant', message: '风铃响了。', data: { stat_data } }]),
      state,
    );
  }
  await append();
  const toggle = name => hud.locator('summary').filter({ hasText: name }).click();
  await toggle('世界');
  await hud.getByText('开店：研磨咖啡豆').waitFor();
  await toggle('店铺人气');
  await hud.locator('progress').last().waitFor();
  assert.deepEqual(await hud.locator('progress').evaluateAll(es => es.map(e => e.value)), [21, 0, 80, 100]);
  await toggle('世界');
  state.店铺人气['Rabbit House'] = 73;
  await append();
  await hud.getByText('73%').waitFor();
  assert.equal(await hud.locator('details[open]').count(), 1);
  assert.ok(await original.evaluate(e => e === document.querySelector('.gt-float')));
  const grip = hud.getByRole('button'),
    start = await hud.boundingBox(),
    handle = await grip.boundingBox();
  await page.mouse.move(handle.x + 10, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x + 80, handle.y + 100);
  await page.mouse.up();
  const moved = await hud.boundingBox();
  assert.equal(moved.x - start.x, 70);
  assert.equal(moved.y - start.y, 90);
  await grip.press('ArrowRight');
  assert.equal((await hud.boundingBox()).x, moved.x + 16);

  const fixture = route => {
    const [w, h] = route.request().url().endsWith('qjltca.png') ? [160, 80] : [80, 160];
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><circle cx="50%" cy="50%" r="30" fill="teal"/></svg>`,
    });
  };
  await page.route('https://files.catbox.moe/*.png', fixture);
  try {
    await page.locator('.gt-head').getByRole('button', { name: '人物' }).click();
    const dialog = page.locator('.gt-dialog'),
      portrait = dialog.locator('.gt-profile img');
    for (const [name, w, h] of [
      ['保登心爱', 160, 80],
      ['香风智乃', 80, 160],
    ]) {
      await dialog.getByRole('button', { name }).click();
      await portrait.evaluate(e => e.decode());
      assert.deepEqual(
        await portrait.evaluate(e => [
          e.naturalWidth,
          e.naturalHeight,
          e.offsetWidth,
          e.offsetHeight,
          getComputedStyle(e).objectFit,
        ]),
        [w, h, 64, 64, 'cover'],
      );
    }
    await dialog.getByRole('button', { name: '关闭' }).click();
  } finally {
    await page.unroute('https://files.catbox.moe/*.png', fixture);
  }
};
