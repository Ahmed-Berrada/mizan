import { useState } from 'react';
import type { TextInputProps } from 'react-native';

import { Field } from './ui';
import { checkNumber, type NumberRules } from '@/lib/number';

type Props = Omit<TextInputProps, 'value' | 'onChangeText'> & {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  rules: NumberRules;
};

/**
 * A number typed by hand. The parent keeps the text and reads it with `checkNumber` when
 * saving; the reason a value is refused shows under the field.
 */
export function NumberField({ value, onChangeText, rules, ...props }: Props) {
  const [touched, setTouched] = useState(false);
  const error = touched || value.trim() !== '' ? checkNumber(value, rules).error : null;
  return (
    <Field
      keyboardType={rules.integer ? 'number-pad' : 'decimal-pad'}
      {...props}
      value={value}
      error={error}
      onChangeText={(text) => {
        setTouched(true);
        onChangeText(text);
      }}
    />
  );
}
