import { careScore, type CareSheet as Sheet, type CareStatus, type SheetIngredient } from '@mizan/core';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Tap } from './Tap';
import { Body, Card, Row, ScoreBadge } from './ui';
import { openSource } from '@/lib/source';
import { space, usePalette } from '@/lib/theme';
import { locale, msg, t } from '@/lib/i18n';

const STATUS_TEXT: Record<CareStatus, string> = {
  banned: msg('Banned'),
  disruptor: msg('Endocrine disruptor'),
  evaluation: msg('Under evaluation'),
  limited: msg('Limited by law'),
  unlisted: msg('Not listed'),
  unknown: msg('Not recognised'),
};

const isAlarm = (s: CareStatus | null) => s === 'banned' || s === 'disruptor';

const date = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** A line that opens on demand: what is behind it is useful, not essential. */
export function Fold({ title, open: startOpen = false, children }: { title: string; open?: boolean; children: ReactNode }) {
  const p = usePalette();
  const [open, setOpen] = useState(startOpen);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: p.border }}>
      <Tap onPress={() => setOpen(!open)} aria-expanded={open} style={{ minHeight: 48, justifyContent: 'center' }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Body style={{ fontWeight: '600', flexShrink: 1 }}>{title}</Body>
          <Body style={{ color: p.accentInk, textDecorationLine: 'underline' }}>{open ? t('Hide') : t('Show')}</Body>
        </Row>
      </Tap>
      {open ? <View style={{ gap: space.md, paddingBottom: space.md }}>{children}</View> : null}
    </View>
  );
}

/** Where a statement comes from, and how fresh it is. */
export function Source({ url, on, label }: { url: string; on: string | null; label?: string }) {
  const p = usePalette();
  return (
    <Tap accessibilityRole="link" onPress={() => openSource(url)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Text style={{ color: p.accentInk, fontSize: 14, textDecorationLine: 'underline' }}>
        {label ?? t('Source')}
        {on ? <Text style={{ color: p.muted }}> · {on}</Text> : null}
      </Text>
    </Tap>
  );
}

function Ingredient({ item }: { item: SheetIngredient }) {
  const p = usePalette();
  return (
    <View>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: space.xs }}>
        <Body style={{ fontWeight: '600', flexShrink: 1 }}>{item.name ?? item.label}</Body>
        <Text style={{ color: isAlarm(item.status) ? p.danger : p.muted, fontSize: 13, fontWeight: '600' }}>{t(STATUS_TEXT[item.status])}</Text>
      </Row>
      {item.mayContain ? <Body muted>{t('Only in some shades or batches.')}</Body> : null}
      {item.findings.map((f) => (
        <View key={`${f.list}-${f.ref}`}>
          <Body muted>{f.reason}</Body>
          {f.rule ? <Text style={{ color: p.muted, fontSize: 14, lineHeight: 20, marginTop: space.xs }}>{f.rule}</Text> : null}
          <Source url={f.url} on={date(f.date)} />
        </View>
      ))}
    </View>
  );
}

/** What the official lists say of each ingredient: what matters, then the rest folded. */
export function CareSheet({ sheet }: { sheet: Sheet }) {
  const serious = sheet.ingredients.filter((i) => isAlarm(i.status) || i.status === 'evaluation');
  const allergens = sheet.ingredients.filter((i) => i.status === 'limited' && i.allergen);
  const limited = sheet.ingredients.filter((i) => i.status === 'limited' && !i.allergen);
  const unknown = sheet.ingredients.filter((i) => i.status === 'unknown');
  const allergy = allergens[0]?.findings.find((f) => f.list === 'annex-III');
  return (
    <View style={{ gap: space.xl }}>
      {serious.length > 0 ? (
        <Card>
          {serious.map((i) => (
            <Ingredient key={i.label} item={i} />
          ))}
        </Card>
      ) : null}
      {sheet.ingredients.length > 0 ? (
        <View>
          {limited.length > 0 ? (
            <Fold title={t('Limited by law ({n})', { n: limited.length })} open={serious.length === 0 && limited.length <= 3}>
              {limited.map((i) => (
                <Ingredient key={i.label} item={i} />
              ))}
            </Fold>
          ) : null}
          {allergens.length > 0 ? (
            <Fold title={t('Fragrance allergens ({n})', { n: allergens.length })} open={serious.length === 0 && limited.length <= 3}>
              <View>
                <Body>{allergens.map((i) => i.name ?? i.label).join(', ')}</Body>
                <Body muted>{allergy?.reason}</Body>
                {allergy ? <Source url={allergy.url} on={date(allergy.date)} /> : null}
              </View>
            </Fold>
          ) : null}
          {unknown.length > 0 ? (
            <Fold title={t('Not recognised ({n})', { n: unknown.length })}>
              <Body>{unknown.map((i) => i.label).join(', ')}</Body>
              <Body muted>{t('Often a typing mistake in the list. We can’t say anything about them.')}</Body>
            </Fold>
          ) : null}
          <Fold title={t('All ingredients ({n})', { n: sheet.ingredients.length })}>
            <Body>{sheet.ingredients.map((i) => i.name ?? i.label).join(', ')}</Body>
          </Fold>
        </View>
      ) : null}
    </View>
  );
}

/** One cosmetic in a list, with its score when the sheet is known. */
export function CareRow({ id, name, brand, detail, sheet, last }: { id: string; name: string; brand: string | null; detail?: string; sheet?: Sheet | null; last?: boolean }) {
  const p = usePalette();
  const status = sheet?.verdict ? t(STATUS_TEXT[sheet.verdict]) : null;
  const health = sheet === undefined ? null : sheet ? careScore(sheet) : { score: null, label: null };
  return (
    <Tap
      onPress={() => router.push({ pathname: '/care/[id]', params: { id } })}
      style={{ minHeight: 56, justifyContent: 'center', paddingVertical: space.sm, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.border }}
    >
      <Row>
        {health ? <ScoreBadge score={health.score} label={health.label} size={40} /> : null}
        <View style={{ flex: 1 }}>
          <Body numberOfLines={1}>{name}</Body>
          <Body muted numberOfLines={1}>
            {[brand, detail].filter(Boolean).join(' · ') || t('Cosmetic')}
          </Body>
          {status ? <Body style={{ fontSize: 14, lineHeight: 20, color: isAlarm(sheet?.verdict ?? null) ? p.danger : p.muted }}>{status}</Body> : null}
        </View>
      </Row>
    </Tap>
  );
}
