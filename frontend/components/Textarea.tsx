'use client';

/** @label "Textarea" */
/** @comment "Campo multilinha acessível com contador de caracteres, validação nativa, altura configurável, variantes e autoexpansão opcional." */
/** @defaultWidth 380 */
/** @defaultHeight 220 */

/* @revyme:native-presets */
import React, { useEffect, useId, useRef, useState } from 'react';
import { withResponsiveProps } from '@revyme/runtime';
const PALETTES = {
  neutral: {
    main: 'var(--color-text-muted, color-mix(in srgb, var(--color-primary) 65%, var(--color-secondary)))',
    soft: 'var(--color-surface-muted, color-mix(in srgb, var(--color-primary) 6%, var(--color-secondary)))',
    border: 'var(--color-border, color-mix(in srgb, var(--color-primary) 18%, var(--color-secondary)))'
  },
  brand: {
    main: 'var(--color-primary, #151515)',
    soft: 'var(--color-surface-muted, color-mix(in srgb, var(--color-primary) 6%, var(--color-secondary)))',
    border: 'var(--color-primary, #151515)'
  },
  info: {
    "main": "var(--color-info)",
    "soft": "color-mix(in srgb, var(--color-info) 12%, var(--color-surface))",
    "border": "color-mix(in srgb, var(--color-info) 42%, var(--color-surface))"
  },
  success: {
    "main": "var(--color-success)",
    "soft": "color-mix(in srgb, var(--color-success) 12%, var(--color-surface))",
    "border": "color-mix(in srgb, var(--color-success) 42%, var(--color-surface))"
  },
  warning: {
    "main": "var(--color-warning)",
    "soft": "color-mix(in srgb, var(--color-warning) 12%, var(--color-surface))",
    "border": "color-mix(in srgb, var(--color-warning) 42%, var(--color-surface))"
  },
  danger: {
    "main": "var(--color-danger)",
    "soft": "color-mix(in srgb, var(--color-danger) 12%, var(--color-surface))",
    "border": "color-mix(in srgb, var(--color-danger) 42%, var(--color-surface))"
  },
  error: {
    "main": "var(--color-error)",
    "soft": "color-mix(in srgb, var(--color-error) 12%, var(--color-surface))",
    "border": "color-mix(in srgb, var(--color-error) 42%, var(--color-surface))"
  }
};
const SIZES = {
  sm: {
    font: 12,
    label: 12,
    hint: 11,
    gap: 5,
    line: 1.45
  },
  md: {
    font: 14,
    label: 13,
    hint: 12,
    gap: 7,
    line: 1.5
  },
  lg: {
    font: 16,
    label: 14,
    hint: 13,
    gap: 8,
    line: 1.55
  }
};
function Textarea({
  label = 'Descrição',
  showLabel = true,
  placeholder = 'Descreva sua solicitação...',
  helperText = 'Informe os detalhes para facilitar o atendimento.',
  defaultValue = '',
  value,
  inputName = 'description',
  name,
  rows = 5,
  autoResize = false,
  maxRows = 12,
  resize = 'none',
  minLength = 0,
  maxLength = 500,
  showCounter = true,
  variant = 'neutral',
  appearance = 'outline',
  size = 'md',
  useCustomColors = false,
  backgroundColor = 'var(--color-surface, var(--color-secondary))',
  borderColor = 'var(--color-border, color-mix(in srgb, var(--color-primary) 18%, var(--color-secondary)))',
  focusColor = 'var(--color-primary, #151515)',
  textColor = 'var(--color-text, var(--color-primary))',
  labelColor = 'var(--color-text, var(--color-primary))',
  helperColor = 'var(--color-text-muted, color-mix(in srgb, var(--color-primary) 65%, var(--color-secondary)))',
  radius = 9,
  contentPadding = 12,
  required = false,
  disabled = false,
  readOnly = false,
  error = false,
  errorMessage = 'Revise o conteúdo informado.',
  onChange,
  onValueChange,
  onFocus,
  onBlur,
  onInvalid,
  ...props
}: any) {
  const uid = useId();
  const fieldId = uid + '-textarea';
  const helperId = uid + '-help';
  const errorId = uid + '-error';
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [uncontrolled, setUncontrolled] = useState(String(defaultValue ?? ''));
  const [focused, setFocused] = useState(false);
  const [invalidMessage, setInvalidMessage] = useState('');
  const controlled = value !== undefined && value !== null;
  const currentValue = controlled ? String(value) : uncontrolled;
  const palette = PALETTES[variant as keyof typeof PALETTES] || PALETTES.neutral;
  const s = SIZES[size as keyof typeof SIZES] || SIZES.md;
  const isUnderline = appearance === 'underline';
  const isSoft = appearance === 'soft';
  const minChars = Number(minLength) > 0 ? Math.floor(Number(minLength)) : undefined;
  const maxChars = Number(maxLength) > 0 ? Math.floor(Number(maxLength)) : undefined;
  const visibleRows = Math.max(2, Math.min(16, Math.floor(Number(rows) || 5)));
  const maxVisibleRows = Math.max(visibleRows, Math.min(30, Math.floor(Number(maxRows) || 12)));
  const pad = Math.max(4, Math.min(32, Number(contentPadding) || 12));
  const rounding = Math.max(0, Math.min(40, Number(radius) || 0));
  const chars = currentValue.length;
  const overLimit = Boolean(maxChars && chars > maxChars);
  const hasError = Boolean(error || invalidMessage || overLimit);
  const alertText = error ? String(errorMessage || 'Revise o conteúdo informado.') : overLimit ? 'Texto acima do limite permitido.' : invalidMessage;
  const hasLabel = Boolean(showLabel && label);
  const lineHeightPx = s.font * s.line;
  const minAreaHeight = Math.ceil(visibleRows * lineHeightPx + 2 * pad + (isUnderline ? 2 : 2));
  const surface = useCustomColors ? backgroundColor : isSoft ? palette.soft : 'transparent';
  const ink = useCustomColors ? textColor : 'var(--color-text, var(--color-primary))';
  const labelInk = hasError ? PALETTES.error.main : useCustomColors ? labelColor : 'var(--color-text, var(--color-primary))';
  const helperInk = useCustomColors ? helperColor : 'var(--color-text-muted, color-mix(in srgb, var(--color-primary) 65%, var(--color-secondary)))';
  const stroke = hasError ? PALETTES.error.main : focused ? useCustomColors ? focusColor : palette.main : useCustomColors ? borderColor : isUnderline ? palette.border : 'var(--color-border, color-mix(in srgb, var(--color-primary) 18%, var(--color-secondary)))';
  const glow = useCustomColors ? focusColor : palette.soft;
  useEffect(() => {
    if (!controlled) setUncontrolled(String(defaultValue ?? ''));
  }, [defaultValue, controlled]);
  useEffect(() => {
    if (!autoResize) return;
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    const maxHeight = Math.ceil(maxVisibleRows * lineHeightPx + 2 * pad + 2);
    const height = Math.min(maxHeight, Math.max(minAreaHeight, element.scrollHeight));
    element.style.height = height + 'px';
    element.style.overflowY = element.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [autoResize, currentValue, minAreaHeight, maxVisibleRows, lineHeightPx, pad]);
  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    if (!controlled) setUncontrolled(next);
    if (invalidMessage) setInvalidMessage('');
    if (typeof onValueChange === 'function') onValueChange(next);
    if (typeof onChange === 'function') onChange(event);
  };
  const handleInvalid = (event: React.FormEvent<HTMLTextAreaElement>) => {
    const element = event.currentTarget;
    const message = element.validity.valueMissing ? 'Preencha este campo.' : element.validity.tooShort ? 'Informe ao menos ' + minChars + ' caracteres.' : element.validity.tooLong ? 'O limite é de ' + maxChars + ' caracteres.' : 'Confira o texto informado.';
    setInvalidMessage(message);
    if (typeof onInvalid === 'function') onInvalid(event);
  };
  const handleFocus = (event: React.FocusEvent<HTMLTextAreaElement>) => {
    setFocused(true);
    if (typeof onFocus === 'function') onFocus(event);
  };
  const handleBlur = (event: React.FocusEvent<HTMLTextAreaElement>) => {
    setFocused(false);
    if (typeof onBlur === 'function') onBlur(event);
  };
  return <div {...props} data-name={props['data-name'] || 'Textarea'} style={__okestreFieldBorder({
    ...__okestreInputStyle({
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'stretch',
      justifyContent: 'flex-start',
      gap: s.gap,
      width: '100%',
      height: '100%',
      minWidth: 0,
      minHeight: 0,
      fontFamily: 'inherit',
      opacity: disabled ? 0.55 : 1
    }),
    ...props.style
  }, false)}>
      {hasLabel && <label htmlFor={fieldId} style={__okestreFieldBorder(__okestreInputStyle({
      display: 'block',
      flexShrink: 0,
      fontSize: s.label,
      fontWeight: 600,
      lineHeight: 1.35,
      color: labelInk,
      cursor: disabled ? 'not-allowed' : 'text',
      overflowWrap: 'anywhere'
    }), false)}>
          {String(label)}
          {required && <span aria-hidden="true" style={__okestreFieldBorder(__okestreInputStyle({
        color: PALETTES.error.main
      }), false)}> *</span>}
        </label>}
      <textarea ref={textareaRef} id={fieldId} name={inputName || name || undefined} value={currentValue} placeholder={placeholder} rows={visibleRows} minLength={minChars} maxLength={maxChars} required={required} disabled={disabled} readOnly={readOnly} aria-label={!hasLabel ? String(label || placeholder || 'Campo de texto multilinha') : undefined} aria-invalid={hasError || undefined} aria-describedby={hasError ? errorId : helperText ? helperId : undefined} onChange={handleChange} onFocus={handleFocus} onBlur={handleBlur} onInvalid={handleInvalid} style={__okestreFieldBorder(__okestreInputStyle({
      boxSizing: 'border-box',
      display: 'block',
      width: '100%',
      flex: autoResize ? '0 0 auto' : '1 1 auto',
      minWidth: 0,
      minHeight: minAreaHeight,
      height: autoResize ? undefined : '100%',
      maxHeight: autoResize ? Math.ceil(maxVisibleRows * lineHeightPx + 2 * pad + 2) : undefined,
      margin: 'var(--margin-0, 0px)',
      padding: pad,
      appearance: 'none',
      WebkitAppearance: 'none',
      border: isUnderline ? 'none' : '1px solid ' + stroke,
      borderBottom: isUnderline ? '1.5px solid ' + stroke : undefined,
      borderRadius: isUnderline ? 0 : rounding,
      outline: 'none',
      backgroundColor: surface,
      boxShadow: focused && !hasError ? '0 0 0 var(--border-hairline-width) color-mix(in srgb, var(--color-focus) 40%, transparent)' : 'none',
      color: ink,
      caretColor: useCustomColors ? focusColor : palette.main,
      fontFamily: 'inherit',
      fontSize: s.font,
      lineHeight: s.line,
      fontWeight: 400,
      textAlign: 'left',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'break-word',
      overflowY: 'auto',
      resize: autoResize ? 'none' : resize === 'vertical' || resize === 'both' ? resize : 'none',
      transition: 'border-color 140ms ease, box-shadow 140ms ease',
      cursor: disabled ? 'not-allowed' : readOnly ? 'default' : 'text'
    }), true)} />
      {(Boolean(helperText) || Boolean(showCounter) || hasError) && <div style={__okestreFieldBorder(__okestreInputStyle({
      boxSizing: 'border-box',
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 'var(--space-2-5, 10px)',
      flexShrink: 0,
      minWidth: 0,
      width: '100%',
      lineHeight: 1.35,
      fontSize: s.hint,
      color: helperInk
    }), false)}>
          <span id={hasError ? errorId : helperId} role={hasError ? 'alert' : undefined} style={__okestreFieldBorder(__okestreInputStyle({
        minWidth: 0,
        flex: '1 1 auto',
        overflowWrap: 'anywhere',
        color: hasError ? PALETTES.error.main : helperInk
      }), false)}>{hasError ? alertText : String(helperText || '')}</span>
          {showCounter && <span aria-label={maxChars ? chars + ' de ' + maxChars + ' caracteres' : chars + ' caracteres'} style={__okestreFieldBorder(__okestreInputStyle({
        flexShrink: 0,
        whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums',
        color: overLimit ? PALETTES.error.main : helperInk
      }), false)}>
              {chars}{maxChars ? ' / ' + maxChars : ''}
            </span>}
        </div>}
    </div>;
}
export default withResponsiveProps(Textarea);
/* @okestre:native-input-presets */
function __okestreInputStyle(original: React.CSSProperties): React.CSSProperties {
  const style = {
    ...original
  } as Record<string, any>;
  const spaces: Record<number, string> = {
    1: 'px',
    2: '0-5',
    4: '1',
    6: '1-5',
    8: '2',
    10: '2-5',
    12: '3',
    16: '4',
    20: '5',
    24: '6',
    28: '7',
    32: '8',
    40: '10',
    48: '12',
    64: '16',
    80: '20',
    96: '24',
    128: '32'
  };
  const space = (n: number): string => {
    if (n === 0) return '0px';
    const sign = n < 0 ? -1 : 1,
      absolute = Math.abs(n),
      token = spaces[absolute];
    if (token) return sign < 0 ? 'calc(-1 * var(--space-' + token + '))' : 'var(--space-' + token + ')';
    return 'calc(var(--space-px) * ' + n + ')';
  };
  const types: Record<number, string> = {
    10: 'overline',
    11: 'overline',
    12: 'caption',
    13: 'label',
    14: 'body-sm',
    15: 'body',
    16: 'body',
    17: 'h6',
    18: 'body-lg',
    20: 'lead',
    21: 'lead',
    24: 'h4',
    25: 'h4'
  };
  const font = typeof style.fontSize === 'number' ? types[style.fontSize] : String(style.fontSize || '').match(/--typo-([a-z0-9-]+)-size/)?.[1];
  if (font) {
    style.fontSize = 'var(--typo-' + font + '-size)';
    style.fontFamily = 'var(--typo-' + font + '-font)';
    if (style.lineHeight !== undefined) style.lineHeight = 'var(--typo-' + font + '-line-height)';
    if (style.fontWeight !== undefined) style.fontWeight = 'var(--typo-' + font + '-weight)';
    style.letterSpacing = 'var(--typo-' + font + '-spacing)';
  } else if (style.fontFamily === 'inherit') style.fontFamily = 'var(--typo-body-sm-font)';
  for (const key of ['padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'gap', 'rowGap', 'columnGap', 'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft']) {
    const value = style[key];
    if (typeof value === 'number') style[key] = space(value);else if (typeof value === 'string' && !value.includes('var(') && /^-?[\d.]+(?:px)?(?:\s+-?[\d.]+(?:px)?)*$/.test(value)) style[key] = value.split(/\s+/).map(v => space(parseFloat(v))).join(' ');
  }
  for (const key of ['height', 'minHeight', 'width', 'minWidth']) {
    if (typeof style[key] === 'number' && style[key] > 0) style[key] = space(style[key]);
  }
  const radii: Record<number, string> = {
    2: '2xs',
    3: 'xs',
    4: 'xs',
    5: 'sm',
    6: 'sm',
    7: 'sm',
    8: 'control',
    9: 'control',
    10: 'control',
    12: 'card',
    16: 'xl',
    20: '2xl',
    24: '3xl',
    32: '4xl',
    999: 'full',
    9999: 'full'
  };
  if (typeof style.borderRadius === 'number' && style.borderRadius > 0) style.borderRadius = radii[style.borderRadius] ? 'var(--radius-' + radii[style.borderRadius] + ')' : space(style.borderRadius);
  for (const key of ['border', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
    if (typeof style[key] === 'string') style[key] = style[key].replace(/^1px solid /, 'var(--border-hairline-width) solid ');
  }
  const colors: Record<string, string> = {
    '#0f172a': 'color-text',
    '#334155': 'color-text',
    '#64748b': 'color-text-muted',
    '#94a3b8': 'color-text-light',
    '#cbd5e1': 'color-border-strong',
    '#e2e8f0': 'color-border',
    '#ffffff': 'color-surface',
    '#fff': 'color-surface'
  };
  for (const key of ['color', 'backgroundColor', 'background', 'borderColor', 'caretColor']) {
    if (typeof style[key] === 'string' && colors[style[key].toLowerCase()]) style[key] = 'var(--' + colors[style[key].toLowerCase()] + ')';
  }
  return style;
}

/* @okestre:uniform-field-border */
function __okestreFieldBorder(original: React.CSSProperties, nativeControl: boolean): React.CSSProperties {
  const style = {
    ...original
  } as Record<string, any>;
  // Native browser bevels must never compete with the Design System border.
  if (nativeControl) {
    if (style.appearance === undefined) style.appearance = 'none';
    if (style.WebkitAppearance === undefined) style.WebkitAppearance = 'none';
  }
  const sides = ['Top', 'Right', 'Bottom', 'Left'];
  const hasSide = sides.some(side => Object.prototype.hasOwnProperty.call(style, 'border' + side));
  if (hasSide && style.border !== undefined) {
    // Do not mix shorthand border with side shorthands. React can clear the
    // bottom side when switching appearances, exposing the UA inset border.
    const split = (value: any): [string, string, string] | null => {
      if (value === 0 || value === '0' || value === 'none') return ['0', 'none', 'currentColor'];
      if (typeof value !== 'string') return null;
      const match = /^((?:var\([^)]*\)|[\d.]+(?:px|em|rem)?|thin|medium|thick))\s+(solid|dashed|dotted|double|none|hidden|groove|ridge|inset|outset)\s+(.+)$/.exec(value.trim());
      return match ? [match[1] === '1px' ? 'var(--border-hairline-width)' : match[1], match[2], match[3]] : null;
    };
    const base = split(style.border);
    const resolved = sides.map(side => style['border' + side] === undefined ? base : split(style['border' + side]));
    if (base && resolved.every(Boolean)) {
      const values = resolved as [string, string, string][];
      const compact = (items: string[]) => items.every(v => v === items[0]) ? items[0] : items.join(' ');
      delete style.border;
      for (const side of sides) delete style['border' + side];
      // Explicit field color overrides (e.g. Select's native color picker)
      // continue to take precedence over the default semantic border.
      if (style.borderWidth === undefined) style.borderWidth = compact(values.map(v => v[0]));
      if (style.borderStyle === undefined) style.borderStyle = compact(values.map(v => v[1]));
      if (style.borderColor === undefined) style.borderColor = compact(values.map(v => v[2]));
    }
  }
  return style;
}
