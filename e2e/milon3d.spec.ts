import { expect, test } from './fixtures';

const SQUAT = 'Barbell_Squat';

test('turn Milon during an exercise', async ({ app, server }) => {
  // The 3D library only warns when a body and its bones don't match, and then draws him out of shape.
  const warnings: string[] = [];
  app.on('console', (m) => m.text().includes('THREE.') && warnings.push(m.text()));
  await app.goto(`${server.url}/exercise/${SQUAT}`);
  const milon = app.getByRole('img', { name: /Squat, animated/ });
  await expect(milon.locator('canvas')).toBeVisible();
  // From the side first: that is where a movement is judged.
  const side = app.getByRole('button', { name: 'Side', exact: true });
  await expect(side).toHaveAttribute('aria-selected', 'true');
  await app.getByRole('button', { name: 'Pause' }).click();
  await expect(app.getByRole('button', { name: 'Play' })).toBeVisible();

  const before = await milon.screenshot();
  const box = await milon.boundingBox();
  if (!box) throw new Error('Milon has no place on screen');
  await app.mouse.move(box.x + 80, box.y + 150);
  await app.mouse.down();
  await app.mouse.move(box.x + 240, box.y + 150, { steps: 5 });
  await app.mouse.up();
  await expect(side).toHaveAttribute('aria-selected', 'false');
  await expect.poll(async () => (await milon.screenshot()).equals(before)).toBe(false);
  expect(warnings).toEqual([]);
});

test('show a still Milon when the device cannot draw in 3D', async ({ app, server }) => {
  await app.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await app.goto(`${server.url}/exercise/${SQUAT}`);
  await expect(app.getByRole('img', { name: /Squat, animated/ })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Side', exact: true })).toHaveCount(0);
});
