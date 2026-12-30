import type { Confidence, ScoreLabel } from '@mizan/core';
import { createContext, useContext, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Appear } from './Appear';
import { Backdrop } from './Backdrop';
import { Notices } from './Notices';
import { Tap } from './Tap';
import { LABEL_COLOR, LABEL_ON, LABEL_TEXT, radius, space, usePalette } from '@/lib/theme';
import { useAction } from '@/lib/useAction';
import { msg, t } from '@/lib/i18n';

/** Shown above every screen under it: the tabs put the server banner there. */
export const ScreenBanner = createContext<ReactNode>(null);

export function Screen({ children, scroll = true, tight, footer, backdrop }: { children: ReactNode; scroll?: boolean; /** Narrow margins, for a screen full of tables. */ tight?: boolean; footer?: ReactNode; /** The drawing that moves behind the page. */ backdrop?: boolean }) {
  const p = usePalette();
  const banner = useContext(ScreenBanner);
  const body = scroll ? (
    <ScrollView contentContainerStyle={[styles.screenBody, tight ? styles.tight : null]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.screenBody, { flex: 1 }]}>{children}</View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={['top', 'left', 'right']}>
      {banner}
      <View style={{ flex: 1 }}>
        {backdrop ? <Backdrop /> : null}
        <Appear style={{ flex: 1 }}>{body}</Appear>
        <Notices />
      </View>
      {footer}
    </SafeAreaView>
  );
}

/** Waiting. Always coloured: left alone, the web one is blue. */
export function Spinner({ label }: { label?: string }) {
  const p = usePalette();
  return <ActivityIndicator accessibilityLabel={label} color={p.accentInk} />;
}

export function Title({ children }: { children: ReactNode }) {
  const p = usePalette();
  return <Text accessibilityRole="header" style={[styles.title, Platform.OS === 'web' ? ({ color: p.bg, WebkitTextStroke: `3px ${p.text}`, paintOrder: 'stroke fill' } as object) : { color: p.text }]}>{children}</Text>;
}

/** A second action: words with a line under them, and room for the thumb. */
export function TextLink({ label, onPress }: { label: string; onPress: () => unknown }) {
  const p = usePalette();
  return (
    <Tap onPress={onPress} accessibilityLabel={label} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={[styles.link, { color: p.accentInk }]}>{label}</Text>
    </Tap>
  );
}

/** A card pressed as a whole: its edge is darker than the one of a plain card. Put no other button inside. */
export function TapCard({ label, onPress, children, style }: { label: string; onPress: () => unknown; children: ReactNode; style?: ViewStyle }) {
  const p = usePalette();
  return (
    <Tap onPress={onPress} accessibilityLabel={label} style={[styles.card, { borderColor: p.line, backgroundColor: p.card }, style]}>
      {children}
    </Tap>
  );
}

export function Body({ children, muted, style, numberOfLines }: { children: ReactNode; muted?: boolean; style?: object; numberOfLines?: number }) {
  const p = usePalette();
  return (
    <Text numberOfLines={numberOfLines} style={[styles.body, { color: muted ? p.muted : p.text }, style]}>
      {children}
    </Text>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ gap: space.sm }}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: p.text }]}>{title}</Text>
      {children}
    </View>
  );
}

/** A group set apart by a thin frame. Never put one inside another. */
export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const p = usePalette();
  return <View style={[styles.card, { borderColor: p.border, backgroundColor: p.card }, style]}>{children}</View>;
}

interface ButtonProps {
  label: string;
  /** May be async: the button stays busy until it settles, and failures are shown. */
  onPress: () => unknown;
  kind?: 'primary' | 'secondary' | 'danger';
  busy?: boolean;
  disabled?: boolean;
}

export function Button({ label, onPress, kind = 'primary', busy: externalBusy, disabled }: ButtonProps) {
  const p = usePalette();
  const action = useAction();
  const busy = externalBusy || action.busy;
  const bg = kind === 'primary' ? p.accent : 'transparent';
  const fg = kind === 'primary' ? p.accentText : kind === 'danger' ? p.danger : p.accentInk;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled || busy), busy }}
      onPress={() => void action.run(onPress)}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: kind === 'primary' ? bg : p.line, opacity: disabled ? 0.5 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string; error?: string | null }) {
  const p = usePalette();
  const { label, error, style, ...rest } = props;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={[styles.fieldLabel, { color: p.muted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        aria-invalid={Boolean(error)}
        placeholderTextColor={p.muted}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { color: p.text, borderColor: error ? p.danger : p.line, backgroundColor: p.card }, style]}
        {...rest}
      />
      {error ? <Text style={{ color: p.danger, fontSize: 13 }}>{error}</Text> : null}
    </View>
  );
}

export function ScoreBadge({ score, label, size = 44 }: { score: number | null; label: ScoreLabel | null; size?: number }) {
  const p = usePalette();
  const color = label ? LABEL_COLOR[label] : p.border;
  return (
    <View
      accessibilityLabel={score === null ? t('No score') : t('Score {score} out of 100, {label}', { score, label: label ? t(label) : '' })}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: label ? LABEL_ON : p.text, fontWeight: '700', fontSize: size * 0.38 }}>{score ?? '–'}</Text>
    </View>
  );
}

export function LabelText({ label }: { label: ScoreLabel | null }) {
  const p = usePalette();
  return (
    <Text style={{ color: label ? p.label[label] : p.muted, fontWeight: '600' }}>
      {t(label ? LABEL_TEXT[label] : 'Not enough data')}
    </Text>
  );
}

const CONFIDENCE_TEXT: Record<Confidence, string> = {
  high: msg('Reliable data'),
  medium: msg('Some data doubts'),
  low: msg('Unreliable data'),
};

export function ConfidencePill({ confidence }: { confidence: Confidence }) {
  const p = usePalette();
  const color = confidence === 'high' ? p.muted : confidence === 'medium' ? p.text : p.danger;
  return (
    <View style={[styles.pill, { borderColor: color }]}>
      <Text style={{ color, fontSize: 12, fontWeight: '600' }}>{t(CONFIDENCE_TEXT[confidence])}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.md }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  screenBody: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: space.lg, gap: space.xl, paddingBottom: 48 },
  tight: { paddingHorizontal: space.md, gap: space.lg },
  title: { fontSize: 38, lineHeight: 44, fontWeight: '700', letterSpacing: -0.4 },
  link: { fontSize: 16, fontWeight: '500', textDecorationLine: 'underline' },
  body: { fontSize: 16, lineHeight: 22 },
  sectionTitle: { fontSize: 20, fontWeight: '600', letterSpacing: -0.4 },
  card: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: space.md },
  button: { borderRadius: radius.sm, borderWidth: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  fieldLabel: { fontSize: 13, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: 12, fontSize: 16 },
  pill: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
});
