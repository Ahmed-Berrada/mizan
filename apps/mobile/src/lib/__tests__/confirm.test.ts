import { Alert, Platform, type AlertButton } from 'react-native';

import { confirm } from '../confirm';

const os = Platform.OS;
afterEach(() => {
  Platform.OS = os;
  jest.restoreAllMocks();
});

const press = (index: number) =>
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons?: AlertButton[]) => buttons?.[index]?.onPress?.());

it('resolves with the button pressed on a phone', async () => {
  Platform.OS = 'ios';
  press(1);
  await expect(confirm('Delete?', 'Gone for good.', 'Delete')).resolves.toBe(true);
  press(0);
  await expect(confirm('Delete?', 'Gone for good.', 'Delete')).resolves.toBe(false);
});

it('uses the browser dialog on web', async () => {
  Platform.OS = 'web';
  const ask = jest.fn(() => true);
  Object.assign(globalThis, { window: Object.assign(globalThis.window ?? {}, { confirm: ask }) });
  await expect(confirm('Delete?', 'Gone for good.', 'Delete')).resolves.toBe(true);
  expect(ask).toHaveBeenCalledWith('Delete?\n\nGone for good.');
});
