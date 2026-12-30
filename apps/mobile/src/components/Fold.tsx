import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Tap } from './Tap';
import { Body, Row } from './ui';
import { space, usePalette } from '@/lib/theme';

/** A section closed until I open it: its title, and one value that is often enough. */
export function Fold({ title, value, children }: { title: string; value?: string | null; children: ReactNode }) {
  const p = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: p.border }}>
      <Tap accessibilityLabel={value ? `${title}, ${value}` : title} aria-expanded={open} onPress={() => setOpen(!open)}>
        <Row style={{ minHeight: 52 }}>
          <Body style={{ flex: 1, fontWeight: '600' }}>{title}</Body>
          {value ? <Body muted>{value}</Body> : null}
          <Body style={{ color: p.accentInk, fontSize: 22, width: 16, textAlign: 'center' }}>{open ? '–' : '+'}</Body>
        </Row>
      </Tap>
      {open ? <View style={{ gap: space.sm, paddingBottom: space.lg }}>{children}</View> : null}
    </View>
  );
}
