import { useKeepAwake } from 'expo-keep-awake';

const Awake = () => {
  useKeepAwake();
  return null;
};

/** Keeps the screen on while it is mounted. */
export const KeepAwake = Awake;
