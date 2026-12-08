import { useState, type InputHTMLAttributes } from 'react';

/**
 * A whole-number box that can be cleared and retyped. The number is only kept between
 * `min` and `max` once you leave the box, so deleting "1" to type "2" doesn't give "12".
 */
export function NumberBox({
  value,
  min,
  max,
  onChange,
  ...rest
}: { value: number; min: number; max?: number; onChange: (n: number) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'>) {
  const [text, setText] = useState(String(value));
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min, Math.round(n)));
  return (
    <input
      {...rest}
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '');
        setText(t);
        if (t) onChange(clamp(Number(t)));
      }}
      onBlur={() => {
        const n = text ? clamp(Number(text)) : value;
        setText(String(n));
        onChange(n);
      }}
    />
  );
}
