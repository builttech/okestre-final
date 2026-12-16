'use client';

import React, { useEffect, useRef, useState, useCallback, useId } from 'react';
import { actions } from '@/integrations/actions';
type Condition = {
  nodeId: string;
  fieldName: string;
  operator: string;
  value: string;
  value2?: string;
};
type MathOperand = {
  nodeId?: string;
  constant?: string;
};
type MathConfiguration = {
  operation: string;
  left: MathOperand;
  right: MathOperand;
  decimals?: number;
};
type TextAnimation = {
  effect: string;
  durationMs?: number;
};
type Action = {
  targetId: string;
  kind: string;
  value: string;
  prop?: string;
  timeoutMs?: number;
  math?: MathConfiguration;
  textAnimation?: TextAnimation;
};
type Group = {
  match: string;
  conditions: Condition[];
};
type Rule = {
  id: string;
  sourceId: string;
  trigger: string;
  match: string;
  conditions: Condition[];
  groups?: Group[];
  groupMatch?: string;
  actions: Action[];
  otherwise: Action[];
  exclusiveGroup?: string;
  exclusiveInitial?: boolean;
  exclusiveOff?: string;
};
type ResponseContext = {
  source: HTMLElement;
  data: unknown;
  depth: number;
};
const textPresets = [{
  "name": "None",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 1,
    "scale": 1,
    "blur": 0,
    "rotateX": 0,
    "rotateY": 0,
    "rotateZ": 0,
    "skewX": 0,
    "skewY": 0,
    "x": 0,
    "y": 0,
    "transition": {
      "type": "tween",
      "duration": 0,
      "ease": "linear"
    }
  }
}, {
  "name": "Fade In",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "transition": {
      "type": "tween",
      "duration": 0.8,
      "ease": "easeOut"
    }
  }
}, {
  "name": "Slide Up",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "y": 20,
    "transition": {
      "type": "spring",
      "stiffness": 300,
      "damping": 30
    }
  }
}, {
  "name": "Slide Down",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "y": -20,
    "transition": {
      "type": "spring",
      "stiffness": 300,
      "damping": 30
    }
  }
}, {
  "name": "Slide Left",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "x": 20,
    "transition": {
      "type": "spring",
      "stiffness": 300,
      "damping": 30
    }
  }
}, {
  "name": "Slide Right",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "x": -20,
    "transition": {
      "type": "spring",
      "stiffness": 300,
      "damping": 30
    }
  }
}, {
  "name": "Scale Up",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "scale": 0.5,
    "transition": {
      "type": "spring",
      "stiffness": 300,
      "damping": 30
    }
  }
}, {
  "name": "Bounce",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "scale": 0.3,
    "y": -30,
    "transition": {
      "type": "spring",
      "duration": 0.6,
      "bounce": 0.5
    }
  }
}, {
  "name": "Blur",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "blur": 10,
    "scale": 1.2,
    "transition": {
      "type": "tween",
      "duration": 1,
      "ease": "easeOut"
    }
  }
}, {
  "name": "Rotate",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "rotateZ": 90,
    "scale": 0.8,
    "transition": {
      "type": "spring",
      "stiffness": 300,
      "damping": 30
    }
  }
}, {
  "name": "Flip",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "rotateX": 90,
    "transition": {
      "type": "spring",
      "stiffness": 300,
      "damping": 30
    }
  }
}, {
  "name": "Glitch",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "skewX": 20,
    "x": 10,
    "y": -5,
    "transition": {
      "type": "tween",
      "duration": 0.3,
      "ease": "easeInOut"
    }
  }
}, {
  "name": "Elastic",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "scale": 0,
    "transition": {
      "type": "spring",
      "stiffness": 500,
      "damping": 15
    }
  }
}, {
  "name": "Wave",
  "config": {
    "animationType": "character",
    "delay": 0.05,
    "opacity": 0,
    "y": -15,
    "transition": {
      "type": "spring",
      "duration": 0.6,
      "bounce": 0.4
    }
  }
}, {
  "name": "Masked Rise",
  "config": {
    "animationType": "word",
    "mask": true,
    "delay": 0.065,
    "opacity": 0,
    "y": "110%",
    "transition": {
      "type": "tween",
      "duration": 0.72,
      "ease": [0.22, 1, 0.36, 1]
    }
  }
}, {
  "name": "Soft Reveal",
  "config": {
    "animationType": "word",
    "delay": 0.055,
    "opacity": 0,
    "blur": 6,
    "y": 12,
    "transition": {
      "type": "tween",
      "duration": 0.78,
      "ease": [0.16, 1, 0.3, 1]
    }
  }
}, {
  "name": "Kinetic Pop",
  "config": {
    "animationType": "character",
    "delay": 0.027,
    "opacity": 0,
    "scale": 0.68,
    "y": 12,
    "transition": {
      "type": "spring",
      "stiffness": 440,
      "damping": 24
    }
  }
}, {
  "name": "Word Cascade",
  "config": {
    "animationType": "word",
    "delay": 0.115,
    "opacity": 0,
    "y": 35,
    "rotateZ": -5,
    "transition": {
      "type": "spring",
      "stiffness": 260,
      "damping": 29
    }
  }
}, {
  "name": "Editorial Wipe",
  "config": {
    "animationType": "line",
    "mask": true,
    "delay": 0.13,
    "opacity": 0,
    "y": "100%",
    "transition": {
      "type": "tween",
      "duration": 0.85,
      "ease": [0.76, 0, 0.24, 1]
    }
  }
}, {
  "name": "Cinematic Blur",
  "config": {
    "animationType": "word",
    "delay": 0.085,
    "opacity": 0,
    "blur": 14,
    "scale": 1.08,
    "transition": {
      "type": "tween",
      "duration": 0.9,
      "ease": [0.22, 1, 0.36, 1]
    }
  }
}, {
  "name": "Perspective Tilt",
  "config": {
    "animationType": "character",
    "delay": 0.038,
    "opacity": 0,
    "rotateX": -70,
    "y": 18,
    "transition": {
      "type": "spring",
      "stiffness": 255,
      "damping": 27
    }
  }
}, {
  "name": "Magnetic Lift",
  "config": {
    "animationType": "character",
    "delay": 0.023,
    "opacity": 0,
    "y": 25,
    "scale": 0.88,
    "transition": {
      "type": "spring",
      "stiffness": 520,
      "damping": 26
    }
  }
}, {
  "name": "Smooth Drift",
  "config": {
    "animationType": "word",
    "delay": 0.072,
    "opacity": 0,
    "x": 28,
    "blur": 3,
    "transition": {
      "type": "tween",
      "duration": 0.8,
      "ease": [0.16, 1, 0.3, 1]
    }
  }
}, {
  "name": "Liquid Bounce",
  "config": {
    "animationType": "character",
    "delay": 0.042,
    "opacity": 0,
    "y": -30,
    "scale": 0.65,
    "transition": {
      "type": "spring",
      "stiffness": 340,
      "damping": 14
    }
  }
}, {
  "name": "Micro Fade",
  "config": {
    "animationType": "character",
    "delay": 0.018,
    "opacity": 0,
    "y": 5,
    "transition": {
      "type": "tween",
      "duration": 0.38,
      "ease": [0.25, 1, 0.5, 1]
    }
  }
}, {
  "name": "Staggered Zoom",
  "config": {
    "animationType": "word",
    "delay": 0.09,
    "opacity": 0,
    "scale": 1.3,
    "blur": 4,
    "transition": {
      "type": "tween",
      "duration": 0.68,
      "ease": [0.22, 1, 0.36, 1]
    }
  }
}] as Array<{
  name: string;
  config: any;
}>;
const textPresetAliases: Record<string, string> = {
  fade: 'Fade In',
  slideUp: 'Slide Up',
  slideDown: 'Slide Down',
  scale: 'Scale Up'
};
const motionAllowed = () => typeof window.matchMedia !== 'function' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const resolveTextSpec = (animation: TextAnimation) => {
  const name = textPresetAliases[animation.effect] ?? animation.effect;
  const preset = textPresets.find(p => p.name === name && name !== 'None');
  if (!preset) return undefined;
  const spec = {
    ...preset.config,
    trigger: 'appear' as const,
    disabled: false
  };
  if (animation.durationMs && spec.transition?.type === 'tween') spec.transition = {
    ...spec.transition,
    duration: animation.durationMs / 1000
  };
  return spec;
};
export function useRevymeLogicProps(allowed: string[], externalRef?: React.Ref<HTMLElement>, codeVariants?: Array<{
  id: string;
  props: Record<string, string | number | boolean>;
}>) {
  const element = useRef<HTMLElement | null>(null);
  const [overrides, setOverrides] = useState<Record<string, unknown>>({});
  const [exclusive, setExclusive] = useState(false);
  const lastText = useRef<Record<string, unknown>>({});
  const revision = useRef(0);
  const [playback, setPlayback] = useState<Record<string, {
    revision: number;
    spec: any;
  }>>({});
  const ref = useCallback((node: HTMLElement | null) => {
    element.current = node;
    if (typeof externalRef === 'function') {
      const cleanup = externalRef(node);
      if (typeof cleanup === 'function') return () => {
        element.current = null;
        cleanup();
      };
    } else if (externalRef) (externalRef as {
      current: HTMLElement | null;
    }).current = node;
  }, [externalRef]);
  const signature = JSON.stringify([allowed, codeVariants]);
  useEffect(() => {
    const host = element.current;
    if (!host) return;
    const receive = (event: Event) => {
      if (event.target !== host) return;
      const detail = (event as CustomEvent<{
        prop: string;
        value: unknown;
        exclusive?: boolean;
        textAnimation?: TextAnimation;
      }>).detail;
      if (!detail) return;
      if (detail.prop === 'initialVariant' && codeVariants) {
        const variant = codeVariants.find(v => v.id === detail.value);
        if (!variant) return;
        const entries = Object.entries(variant.props).filter(([key]) => allowed.includes(key));
        setOverrides(previous => entries.every(([key, value]) => Object.is(previous[key], value)) ? previous : {
          ...previous,
          ...Object.fromEntries(entries)
        });
        return;
      }
      if (!allowed.includes(detail.prop) || ['style', 'children', 'ref', 'className', '__proto__', 'constructor', '__revymeLogicId'].includes(detail.prop)) return;
      if (detail.exclusive && detail.prop === 'initialVariant') setExclusive(true);
      if (lastText.current[detail.prop] !== detail.value) {
        lastText.current[detail.prop] = detail.value;
        const spec = detail.textAnimation && motionAllowed() ? resolveTextSpec(detail.textAnimation) : undefined;
        const next = {
          revision: ++revision.current,
          spec
        };
        setPlayback(previous => ({
          ...previous,
          [detail.prop]: next
        }));
      }
      setOverrides(previous => previous[detail.prop] === detail.value ? previous : {
        ...previous,
        [detail.prop]: detail.value
      });
    };
    host.addEventListener('revyme:logic-prop', receive);
    return () => host.removeEventListener('revyme:logic-prop', receive);
  }, [signature, ref]);
  const read = <T,>(name: string, fallback: T): T => {
    if (!(name in overrides)) {
      lastText.current[name] = fallback;
      return fallback;
    }
    const value = overrides[name];
    if (typeof fallback === 'function') return fallback;
    if (typeof fallback === 'boolean') return (value === true || value === 'true') as T;
    if (typeof fallback === 'number') {
      const number = Number(value);
      return (Number.isFinite(number) ? number : fallback) as T;
    }
    return value as T;
  };
  const activeText = (props: string[]) => props.map(p => playback[p]).filter(Boolean).sort((a, b) => b.revision - a.revision)[0];
  const textKey = (props: string[]) => activeText(props)?.revision ?? 0;
  const textSpec = (props: string[]) => motionAllowed() ? activeText(props)?.spec ?? {
    animationType: 'full',
    disabled: true,
    trigger: 'appear'
  } : {
    animationType: 'full',
    disabled: true,
    trigger: 'appear'
  };
  return {
    ref,
    read,
    exclusive,
    textKey,
    textSpec
  };
}
export function mountComponentLogic(scope: HTMLElement, rules: Rule[], registry: typeof actions) {
  let diagnosticOrigin: string | null = null,
    sameDebug = document.documentElement.dataset.revymeLogicDebug === 'true';
  const debug = (event: MessageEvent) => {
    if (event.source === window.parent && event.source !== window && ['http://localhost:3333', 'http://127.0.0.1:3333', 'http://localhost:4333', 'http://127.0.0.1:4333', window.location.origin].includes(event.origin) && event.data?.type === 'revyme:logic-debug') {
      diagnosticOrigin = event.data.enabled ? event.origin : null;
      if (diagnosticOrigin) watch();
    }
  };
  const localDebug = (event: Event) => {
    sameDebug = !!(event as CustomEvent).detail?.enabled;
    if (sameDebug) watch();
  };
  window.addEventListener('revyme:logic-debug', localDebug);
  window.addEventListener('message', debug);
  if (window.parent !== window) window.parent.postMessage({
    type: 'revyme:logic-ready'
  }, '*');
  const trace = (rule: string, trigger: string, phase: string, message: string) => {
    if (!diagnosticOrigin && !sameDebug) return;
    const entry = {
      time: Date.now(),
      rule,
      trigger,
      phase,
      message: String(message).slice(0, 500)
    };
    scope.dispatchEvent(new CustomEvent('revyme:logic-diagnostic', {
      bubbles: true,
      detail: entry
    }));
    if (diagnosticOrigin) window.parent.postMessage({
      type: 'revyme:logic-diagnostic',
      entry
    }, diagnosticOrigin);
  };
  const pending = new Set<string>(),
    controllers = new Map<string, AbortController>();
  let alive = true;
  const remembered = new Map<HTMLElement, {
    disabled?: boolean;
    aria: string | null;
    hidden: boolean;
    display: string;
    priority: string;
  }>();
  const elements = () => Array.from(scope.querySelectorAll<HTMLElement>('[data-revyme-logic-id]')).concat(scope.hasAttribute('data-revyme-logic-id') || scope.hasAttribute('data-revyme-logic-owner-id') ? [scope] : []);
  let addressCache: Map<string, HTMLElement> | null = null;
  const host = (id: string) => {
    if (!addressCache) {
      addressCache = new Map();
      for (const el of elements()) {
        const closest = el.closest('[data-revyme-logic-scope]');
        if (closest === scope || closest === el) {
          const key = el.getAttribute('data-revyme-logic-id');
          if (key && !addressCache.has(key)) addressCache.set(key, el);
          if (el === scope) {
            const owned = el.getAttribute('data-revyme-logic-owner-id');
            if (owned) addressCache.set(owned, el);
          }
        }
      }
    }
    return addressCache.get(id);
  };
  const field = (el: HTMLElement | undefined, name = '') => {
    if (!el) return undefined;
    const list = (el.matches('input,textarea,select') ? [el] : Array.from(el.querySelectorAll('input,textarea,select'))) as (HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement)[];
    const matches = list.filter(input => !name || input.name === name);
    const primary = matches.filter(input => input.getAttribute('data-logic-field') === 'primary');
    return primary.length === 1 ? primary[0] : matches.length === 1 ? matches[0] : undefined;
  };
  const read = (data: unknown, path: string): unknown => {
    let current = data;
    for (const key of path.split('.').filter(Boolean)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key) || !current || typeof current !== 'object') return undefined;
      current = (current as Record<string, unknown>)[key];
    }
    return current;
  };
  const value = (expression: string, ctx?: ResponseContext) => expression.startsWith('$response.') ? String(read(ctx?.data, expression.slice(10)) ?? '') : expression;
  // CPF/CNPJ formats validate their check digits, not registration or ownership.
  const cpfValid = (raw: string) => {
    const v = raw.replace(/\D/g, '');
    if (v.length !== 11 || /^(.)\1{10}$/.test(v)) return false;
    for (let n = 9; n <= 10; n++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += Number(v[i]) * (n + 1 - i);
      const digit = sum * 10 % 11;
      if ((digit === 10 ? 0 : digit) !== Number(v[n])) return false;
    }
    return true;
  };
  const cnpjValid = (raw: string) => {
    const v = raw.replace(/\D/g, '');
    if (v.length !== 14 || /^(.)\1{13}$/.test(v)) return false;
    for (const [len, weights] of [[12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]], [13, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]]] as const) {
      const sum = weights.reduce((n, w, i) => n + Number(v[i]) * w, 0),
        mod = sum % 11,
        digit = mod < 2 ? 0 : 11 - mod;
      if (digit !== Number(v[len])) return false;
    }
    return true;
  };
  const validCalendarDate = (raw: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
    const date = new Date(raw + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === raw;
  };
  const todayLocal = () => {
    const now = new Date();
    const n = (v: number) => String(v).padStart(2, '0');
    return now.getFullYear() + '-' + n(now.getMonth() + 1) + '-' + n(now.getDate());
  };
  const validTime = (raw: string) => {
    const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
    return !!m && Number(m[1]) <= 23 && Number(m[2]) <= 59 && (!m[3] || Number(m[3]) <= 59);
  };
  const passwordCategories = (s: string) => [/[A-Z]/.test(s), /[a-z]/.test(s), /[0-9]/.test(s), /[^A-Za-z0-9\s]/.test(s)].filter(Boolean).length;
  const parseMathNumber = (raw: string): number | null => {
    const normalized = raw.trim().replace(',', '.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) return null;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  };
  const numericElement = (id: string): number | null => {
    const el = host(id);
    if (!el) return null;
    const input = field(el);
    if (input) return parseMathNumber(input.value);
    if (el.children.length !== 0) return null;
    return parseMathNumber(el.textContent || '');
  };
  const mathOperand = (operand: MathOperand): number | null => operand.nodeId ? numericElement(operand.nodeId) : typeof operand.constant === 'string' ? parseMathNumber(operand.constant) : null;
  const mathResult = (config: MathConfiguration): string | null => {
    const a = mathOperand(config.left),
      b = mathOperand(config.right);
    if (a === null || b === null) return null;
    let result: number;
    switch (config.operation) {
      case 'add':
        result = a + b;
        break;
      case 'subtract':
        result = a - b;
        break;
      case 'multiply':
        result = a * b;
        break;
      case 'divide':
        if (b === 0) return null;
        result = a / b;
        break;
      case 'percentOf':
        result = a * b / 100;
        break;
      case 'percentage':
        if (b === 0) return null;
        result = a / b * 100;
        break;
      case 'modulo':
        if (b === 0) return null;
        result = a % b;
        break;
      default:
        return null;
    }
    if (!Number.isFinite(result)) return null;
    const decimals = config.decimals ?? 2;
    if (!Number.isSafeInteger(decimals) || decimals < 0 || decimals > 8) return null;
    return String(Number(result.toFixed(decimals)));
  };
  const matches = (c: Condition, ctx?: ResponseContext) => {
    if (c.operator === 'responseEquals') {
      const actual = read(ctx?.data, c.fieldName);
      return actual !== undefined && String(actual) === c.value;
    }
    const input = field(host(c.nodeId), c.fieldName);
    if (!input) return false;
    const text = input.value.trim();
    const declaredValidity = input.getAttribute('data-logic-valid');
    const valid = declaredValidity === null ? text !== '' && input.validity.valid && (!('minLength' in input) || input.minLength <= 0 || input.value.length >= input.minLength) : declaredValidity === 'true';
    const numeric = () => parseMathNumber(text);
    const limit = (v: string | undefined) => typeof v === 'string' ? parseMathNumber(v) : null;
    const n = numeric(),
      low = limit(c.value),
      high = limit(c.value2);
    switch (c.operator) {
      case 'valid':
        return valid;
      case 'invalid':
        return !valid;
      case 'empty':
        return text === '';
      case 'notEmpty':
        return text !== '';
      case 'checked':
        return Boolean((input as HTMLInputElement).checked);
      case 'equals':
        return input.value === c.value;
      case 'email':
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
      case 'url':
        try {
          const u = new URL(text);
          return u.protocol === 'http:' || u.protocol === 'https:';
        } catch {
          return false;
        }
      case 'number':
        return n !== null;
      case 'integer':
        return n !== null && Number.isSafeInteger(n);
      case 'date':
        {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
          const d = new Date(text + 'T00:00:00Z');
          return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === text;
        }
      case 'phone':
        return /^\+?[\d\s().-]{8,25}$/.test(text) && text.replace(/\D/g, '').length >= 8;
      case 'contains':
        return c.value !== '' && input.value.includes(c.value);
      case 'startsWith':
        return c.value !== '' && input.value.startsWith(c.value);
      case 'endsWith':
        return c.value !== '' && input.value.endsWith(c.value);
      case 'minLength':
        return low !== null && text.length >= low;
      case 'maxLength':
        return low !== null && text.length <= low;
      case 'positive':
        return n !== null && n > 0;
      case 'negative':
        return n !== null && n < 0;
      case 'zero':
        return n === 0;
      case 'even':
        return n !== null && Number.isSafeInteger(n) && n % 2 === 0;
      case 'odd':
        return n !== null && Number.isSafeInteger(n) && Math.abs(n % 2) === 1;
      case 'notEqualNumber':
        return n !== null && low !== null && n !== low;
      case 'greaterThan':
        return n !== null && low !== null && n > low;
      case 'lessThan':
        return n !== null && low !== null && n < low;
      case 'min':
        return n !== null && low !== null && n >= low;
      case 'max':
        return n !== null && low !== null && n <= low;
      case 'between':
        return n !== null && low !== null && high !== null && n >= low && n <= high;
      case 'lettersOnly':
        return text !== '' && /^[^\W\d_]+$/u.test(text);
      case 'digitsOnly':
        return text !== '' && /^\d+$/.test(text);
      case 'alphanumeric':
        return text !== '' && /^[A-Za-z0-9]+$/.test(text);
      case 'hasSpecial':
        return /[^A-Za-z0-9\s]/.test(input.value);
      case 'hasWhitespace':
        return /\s/.test(input.value);
      case 'uppercase':
        return /[A-Z]/.test(text) && text === text.toLocaleUpperCase();
      case 'lowercase':
        return /[a-z]/.test(text) && text === text.toLocaleLowerCase();
      case 'slug':
        return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text);
      case 'cpf':
        return cpfValid(text);
      case 'cnpj':
        return cnpjValid(text);
      case 'cep':
        return /^\d{5}-?\d{3}$/.test(text);
      case 'uuid':
        return /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(text);
      case 'ipv4':
        {
          const p = text.split('.');
          return p.length === 4 && p.every(v => /^\d{1,3}$/.test(v) && Number(v) <= 255 && (v === '0' || !v.startsWith('0')));
        }
      case 'hexColor':
        return /^#(?:[a-f\d]{3}|[a-f\d]{4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(text);
      case 'json':
        try {
          JSON.parse(text);
          return true;
        } catch {
          return false;
        }
      case 'time':
        return validTime(text);
      case 'dateTime':
        {
          if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return false;
          const parts = text.split('T');
          return validCalendarDate(parts[0]) && validTime(parts[1].replace(/(?:Z|[+-]\d{2}:\d{2})$/, ''));
        }
      case 'futureDate':
        return validCalendarDate(text) && text > todayLocal();
      case 'pastDate':
        return validCalendarDate(text) && text < todayLocal();
      case 'today':
        return validCalendarDate(text) && text === todayLocal();
      case 'weekday':
        return validCalendarDate(text) && ![0, 6].includes(new Date(text + 'T12:00:00Z').getUTCDay());
      case 'weekend':
        return validCalendarDate(text) && [0, 6].includes(new Date(text + 'T12:00:00Z').getUTCDay());
      case 'passwordUpper':
        return /[A-Z]/.test(input.value);
      case 'passwordLower':
        return /[a-z]/.test(input.value);
      case 'passwordDigit':
        return /[0-9]/.test(input.value);
      case 'passwordSpecial':
        return /[^A-Za-z0-9\s]/.test(input.value);
      case 'passwordStrong':
        return input.value.length >= 12 && passwordCategories(input.value) >= 3;
      default:
        return false;
    }
  };
  const remember = (el: HTMLElement) => {
    if (!remembered.has(el)) remembered.set(el, {
      disabled: typeof (el as HTMLButtonElement).disabled === 'boolean' ? (el as HTMLButtonElement).disabled : undefined,
      aria: el.getAttribute('aria-disabled'),
      hidden: el.hidden,
      display: el.style.getPropertyValue('display'),
      priority: el.style.getPropertyPriority('display')
    });
  };
  const report = (error: unknown) => {
    trace('runtime', 'error', 'error', error instanceof Error ? error.message : String(error));
    scope.dispatchEvent(new CustomEvent('revyme:logic-error', {
      bubbles: true,
      detail: {
        error
      }
    }));
    console.error('Component logic:', error);
  };
  const inputAnimations = new Map<HTMLElement, Animation>();
  const animateInput = (el: HTMLElement, animation: TextAnimation) => {
    if (!motionAllowed() || typeof el.animate !== 'function') return;
    const spec = resolveTextSpec({
      effect: 'Fade In',
      durationMs: animation.durationMs
    });
    inputAnimations.get(el)?.cancel();
    try {
      const running = el.animate([{
        color: 'transparent'
      }, {
        color: getComputedStyle(el).color
      }], {
        duration: (spec?.transition?.duration ?? 0.8) * 1000,
        easing: 'ease-out'
      });
      inputAnimations.set(el, running);
      const clear = () => {
        if (inputAnimations.get(el) === running) inputAnimations.delete(el);
      };
      running.onfinish = clear;
      running.oncancel = clear;
    } catch {}
  };
  const applyAction = (a: Action, event: Event, ctx?: ResponseContext, exclusive = false) => {
    if ((a.kind === 'show' || a.kind === 'hide') && !scope.dispatchEvent(new CustomEvent('revyme:visibility', {
      cancelable: true,
      detail: a
    }))) return;
    const el = host(a.targetId);
    if (!el) {
      report(new Error('Logic target missing: ' + a.targetId));
      return;
    }
    const content = value(a.value, ctx);
    trace(a.targetId, event.type, 'action', a.kind);
    if (a.kind === 'enable' || a.kind === 'disable') {
      if (a.kind === 'enable' && [...pending].some(key => key.startsWith(a.targetId + ':'))) return;
      const disabled = a.kind === 'disable';
      const controls = el.matches('button,input,textarea,select,fieldset') ? [el] : Array.from(el.querySelectorAll<HTMLElement>('button,input,textarea,select,fieldset'));
      for (const control of controls) {
        remember(control);
        const native = control as HTMLButtonElement;
        if (native.disabled !== disabled) native.disabled = disabled;
      }
      remember(el);
      if (el.getAttribute('aria-disabled') !== String(disabled)) el.setAttribute('aria-disabled', String(disabled));
      return;
    }
    if (a.kind === 'show' || a.kind === 'hide') {
      remember(el);
      const hidden = a.kind === 'hide';
      if (el.hidden !== hidden) el.hidden = hidden;
      const original = remembered.get(el)!;
      if (hidden) el.style.setProperty('display', 'none', 'important');else if (original.display && original.display !== 'none') el.style.setProperty('display', original.display, original.priority);else if (original.display === 'none') el.style.setProperty('display', 'revert', 'important');else el.style.removeProperty('display');
      if (!hidden && getComputedStyle(el).display === 'none') el.style.setProperty('display', 'revert', 'important');
      return;
    }
    if (a.kind === 'variant' || a.kind === 'setProp') {
      el.dispatchEvent(new CustomEvent('revyme:logic-prop', {
        detail: {
          prop: a.kind === 'variant' ? 'initialVariant' : a.prop,
          value: content,
          exclusive,
          textAnimation: a.kind === 'setProp' ? a.textAnimation : undefined
        }
      }));
      return;
    }
    if (a.kind === 'calculate') {
      if (!a.math) {
        report(new Error('Mathematical operation missing'));
        return;
      }
      const computed = mathResult(a.math);
      if (computed === null) {
        trace(a.targetId, event.type, 'math', 'Operandos inválidos ou divisão por zero');
        return;
      }
      const input = field(el);
      if (input) {
        if (input.value === computed) return;
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set;
        if (setter) setter.call(input, computed);else input.value = computed;
        input.dispatchEvent(new Event('input', {
          bubbles: true
        }));
        input.dispatchEvent(new Event('change', {
          bubbles: true
        }));
      } else if (el.children.length === 0) {
        if (el.textContent !== computed) el.textContent = computed;
      } else report(new Error('Selecione um campo ou elemento de texto simples para o resultado.'));
      return;
    }
    if (a.kind === 'setValue') {
      const input = field(el);
      if (!input) {
        report(new Error('Select a single input as the value target'));
        return;
      }
      const changed = input.value !== content;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set;
      setter?.call(input, content);
      input.dispatchEvent(new Event('input', {
        bubbles: true
      }));
      input.dispatchEvent(new Event('change', {
        bubbles: true
      }));
      if (changed && a.textAnimation) animateInput(input, a.textAnimation);
      return;
    }
    if (a.kind === 'navigate') {
      if (/^(?:\/(?!\/)|https?:\/\/)/i.test(content)) window.location.assign(content);
      return;
    }
    if (a.kind === 'runAction') {
      event.preventDefault();
      const key = a.targetId + ':' + content;
      if (pending.has(key)) return;
      const depth = (ctx?.depth ?? 0) + 1;
      if (depth > 8) {
        report(new Error('Rule cycle interrupted'));
        return;
      }
      const handler = registry[content];
      if (!handler) {
        respond('error', el, {
          message: 'Action not configured: ' + content
        }, depth);
        return;
      }
      const form = el.tagName === 'FORM' ? el as HTMLFormElement : el.closest('form');
      if (form && !form.checkValidity()) return;
      const controller = new AbortController();
      controllers.set(key, controller);
      const before = Array.from(el.matches('button,input,select,textarea') ? [el] : el.querySelectorAll<HTMLElement>('button,input,select,textarea')).map(node => ({
        node: node as HTMLButtonElement,
        disabled: (node as HTMLButtonElement).disabled
      }));
      const release = () => {
        if (alive) for (const item of before) if (item.node.disabled !== item.disabled) item.node.disabled = item.disabled;
      };
      const timeout = Math.min(120000, Math.max(1000, a.timeoutMs || 30000));
      const timer = setTimeout(() => controller.abort(new Error('TIMEOUT: A ação excedeu ' + timeout + ' ms')), timeout);
      const aborted = new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason || new Error('CANCELLED')), {
        once: true
      }));
      pending.add(key);
      respond('loading', el, undefined, depth);
      const context = {
        element: el,
        form,
        data: form ? new FormData(form) : null,
        event,
        signal: controller.signal
      };
      Promise.race([Promise.resolve().then(() => registry[content](context)), aborted]).then(data => {
        pending.delete(key);
        release();
        if (alive) respond('success', el, data, depth);
      }, error => {
        pending.delete(key);
        release();
        if (alive) respond('error', el, {
          message: error instanceof Error ? error.message : String(error),
          code: controller.signal.aborted ? 'TIMEOUT' : 'ACTION_ERROR'
        }, depth);
      }).finally(() => {
        clearTimeout(timer);
        pending.delete(key);
        controllers.delete(key);
        if (alive) watch();
      });
    }
  };
  const evaluate = (trigger: string, event: Event, source?: HTMLElement, data?: unknown, depth = 0) => {
    addressCache = null;
    for (const rule of rules) {
      if (rule.trigger !== trigger || trigger !== 'watch' && source !== host(rule.sourceId)) continue;
      const ctx = source ? {
        source,
        data,
        depth
      } : undefined;
      const groups = rule.groups?.length ? rule.groups : [{
        match: rule.match,
        conditions: rule.conditions
      }];
      const results = groups.map(group => group.conditions.length === 0 || (group.match === 'all' ? group.conditions.every(c => matches(c, ctx)) : group.conditions.some(c => matches(c, ctx))));
      const pass = rule.groupMatch === 'any' ? results.some(Boolean) : results.every(Boolean);
      trace(rule.id, trigger, 'condition', pass ? 'Condições atendidas' : 'Condições não atendidas');
      for (const action of pass ? rule.actions : rule.otherwise) applyAction(action, event, ctx, !!rule.exclusiveGroup);
    }
  };
  function respond(trigger: string, source: HTMLElement, data: unknown, depth: number) {
    trace(source.getAttribute('data-revyme-logic-id') || 'action', trigger, trigger, trigger === 'error' ? String((data as {
      message?: string;
    })?.message || 'Falha') : 'Ação ' + trigger);
    evaluate(trigger, new Event('revyme:response'), source, data, depth);
  }
  let rounds = 0,
    resetQueued = false;
  const watch = () => {
    if (!alive) return;
    if (!resetQueued) {
      resetQueued = true;
      setTimeout(() => {
        rounds = 0;
        resetQueued = false;
      }, 0);
    }
    if (++rounds > 50) {
      observer.disconnect();
      report(new Error('Conflicting rules interrupted'));
      return;
    }
    evaluate('watch', new Event('revyme:watch'));
  };
  const interact = (event: Event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (event.type === 'click' || event.type === 'submit') {
      if (target.closest('[disabled],[aria-disabled="true"]')) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const seen = new Set<HTMLElement>();
      const sources = rules.filter(rule => rule.trigger === event.type).map(rule => host(rule.sourceId)).filter((el): el is HTMLElement => !!el && (el === target || el.contains(target))).sort((a, b) => a.contains(b) ? 1 : b.contains(a) ? -1 : 0);
      for (const source of sources) if (!seen.has(source)) {
        seen.add(source);
        evaluate(event.type, event, source);
      }
    }
    watch();
  };
  const backend = (event: Event) => {
    const detail = (event as CustomEvent<{
      action: string;
      data?: unknown;
      error?: unknown;
    }>).detail;
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-revyme-logic-id]') : null;
    if (target && scope.contains(target)) respond(event.type.endsWith('success') ? 'success' : 'error', target, detail?.data ?? detail?.error, 0);
  };
  scope.addEventListener('input', interact);
  scope.addEventListener('change', interact);
  scope.addEventListener('click', interact, true);
  const __rvRuleKeyboard = new Map<HTMLElement, () => void>();
  const clickIds = new Set(rules.filter(r => r.trigger === 'click').map(r => r.sourceId));
  const wireKeys = () => {
    addressCache = null;
    const current = new Set<HTMLElement>();
    for (const id of clickIds) {
      const el = host(id);
      if (!el) continue;
      current.add(el);
      if (__rvRuleKeyboard.has(el) || el.matches('button,input,textarea,select,a[href],summary,[contenteditable],[role],[tabindex]') || el.querySelector<HTMLElement>('a[href],button,input,select,textarea,[contenteditable=true],[tabindex]')) continue;
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      let space = false;
      const cancel = () => {
        space = false;
      };
      const key = (event: KeyboardEvent) => {
        if (event.target !== el || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || el.closest('[disabled],[aria-disabled=true],[inert]')) {
          cancel();
          return;
        }
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (event.repeat) return;
        if (event.type === 'keydown') {
          if (event.key === 'Enter') el.click();else space = true;
        } else if (event.key === ' ' && space) {
          cancel();
          el.click();
        }
      };
      el.addEventListener('keydown', key);
      el.addEventListener('keyup', key);
      el.addEventListener('blur', cancel);
      __rvRuleKeyboard.set(el, () => {
        el.removeEventListener('keydown', key);
        el.removeEventListener('keyup', key);
        el.removeEventListener('blur', cancel);
        if (el.getAttribute('role') === 'button') el.removeAttribute('role');
        if (el.getAttribute('tabindex') === '0') el.removeAttribute('tabindex');
      });
    }
    for (const [el, remove] of __rvRuleKeyboard) if (!current.has(el)) {
      remove();
      __rvRuleKeyboard.delete(el);
    }
  };
  const keyObserver = new MutationObserver(wireKeys);
  if (clickIds.size) {
    wireKeys();
    keyObserver.observe(scope, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-revyme-logic-id', 'data-revyme-logic-owner-id']
    });
  }
  scope.addEventListener('submit', interact, true);
  scope.addEventListener('revyme:action-success', backend);
  scope.addEventListener('revyme:action-error', backend);
  const initialTimer = setTimeout(() => {
    if (!alive) return;
    addressCache = null;
    const groups = new Map<string, Rule[]>();
    for (const r of rules) if (r.exclusiveGroup) groups.set(r.exclusiveGroup, [...(groups.get(r.exclusiveGroup) || []), r]);
    for (const members of groups.values()) {
      const selected = members.find(r => r.exclusiveInitial);
      const event = new Event('revyme:exclusive-init');
      if (selected) for (const a of selected.actions) applyAction(a, event, undefined, true);else for (const r of members) applyAction({
        targetId: r.sourceId,
        kind: 'variant',
        value: r.exclusiveOff!
      }, event, undefined, true);
    }
  }, 0);
  const observer = new MutationObserver(watch);
  observer.observe(scope, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'aria-disabled', 'value', 'data-logic-valid']
  });
  watch();
  return () => {
    alive = false;
    clearTimeout(initialTimer);
    for (const animation of inputAnimations.values()) animation.cancel();
    inputAnimations.clear();
    window.removeEventListener('message', debug);
    window.removeEventListener('revyme:logic-debug', localDebug);
    for (const controller of controllers.values()) controller.abort(new Error('CANCELLED: Owner unmounted'));
    controllers.clear();
    observer.disconnect();
    scope.removeEventListener('input', interact);
    scope.removeEventListener('change', interact);
    scope.removeEventListener('click', interact, true);
    keyObserver.disconnect();
    for (const remove of __rvRuleKeyboard.values()) remove();
    __rvRuleKeyboard.clear();
    scope.removeEventListener('submit', interact, true);
    scope.removeEventListener('revyme:action-success', backend);
    scope.removeEventListener('revyme:action-error', backend);
    for (const [el, original] of remembered) {
      if (original.disabled !== undefined) (el as HTMLButtonElement).disabled = original.disabled;
      if (original.aria === null) el.removeAttribute('aria-disabled');else el.setAttribute('aria-disabled', original.aria);
      el.hidden = original.hidden;
      if (original.display) el.style.setProperty('display', original.display, original.priority);else el.style.removeProperty('display');
    }
  };
}
/** Internal component-scoped logic without adding a JSX child or a Layers row.
 * Each component instance receives its own stable React useId token. */
export function useRevymeComponentLogic(rules: Rule[]): string {
  const scopeId = useId();
  const signature = JSON.stringify(rules);
  useEffect(() => {
    const scope = Array.from(document.querySelectorAll<HTMLElement>('[data-revyme-logic-scope]')).find(node => node.getAttribute('data-revyme-logic-scope') === scopeId);
    if (!scope || scope.closest('[data-content-root]')) return;
    return mountComponentLogic(scope, rules, actions);
  }, [scopeId, signature]);
  return scopeId;
}
export default function RevymeComponentLogic({
  rules
}: {
  rules: Rule[];
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const signature = JSON.stringify(rules);
  useEffect(() => {
    const scope = anchor.current?.closest<HTMLElement>('[data-revyme-logic-scope]');
    if (!scope || scope.closest('[data-content-root]')) return;
    return mountComponentLogic(scope, rules, actions);
  }, [signature]);
  return <span ref={anchor} hidden aria-hidden="true" />;
}
