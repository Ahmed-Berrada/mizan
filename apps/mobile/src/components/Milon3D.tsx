import type { FigureName } from '@/lib/figures';

import { Figure } from './Figure';

export interface Milon3DProps {
  name: FigureName;
  label: string;
}

/** Outside the web app: the still image. */
export function Milon3D({ name, label }: Milon3DProps) {
  return <Figure name={name} label={label} style={{ width: '100%', maxHeight: 340 }} />;
}
