'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';

/** @iconSet */

const iconConfig = [{
  name: 'icon-1',
  label: 'okestre symbol white',
  x: 0,
  y: 0,
  width: 240,
  height: 232,
  isPrimary: true
}];
const SVG_URL_REF = /url\((['"]?)#([^)'"]+)\1\)/g;
function svgIdsIn(node: React.ReactNode, out: Set<string>): Set<string> {
  if (!React.isValidElement<import('framer-motion').HTMLMotionProps<'div'> & {
    id?: string;
    children?: React.ReactNode;
    [key: string]: unknown;
  }>(node)) return out;
  const p = node.props || {};
  if (typeof p.id === 'string') out.add(p.id);
  React.Children.forEach(p.children, c => svgIdsIn(c, out));
  return out;
}
function scopeUrlRefs(value: string, uid: string, ids: Set<string>): string {
  return value.replace(SVG_URL_REF, (m, q, id) => ids.has(id) ? 'url(' + q + '#' + id + '-' + uid + q + ')' : m);
}
function scopeSvgIds(node: React.ReactNode, uid: string, ids: Set<string>): React.ReactNode {
  if (!React.isValidElement<import('framer-motion').HTMLMotionProps<'div'> & {
    id?: string;
    children?: React.ReactNode;
    [key: string]: unknown;
  }>(node)) return node;
  const p = node.props || {};
  const next: Record<string, unknown> = {};
  let changed = false;
  for (const [k, v] of Object.entries(p)) {
    if (k === 'children') continue;
    if (k === 'id' && typeof v === 'string' && ids.has(v)) {
      next.id = v + '-' + uid;
      changed = true;
      continue;
    }
    if (k === 'style' && v && typeof v === 'object') {
      const ns: Record<string, unknown> = {};
      let sc = false;
      for (const [sk, sv] of Object.entries(v)) {
        const nsv = typeof sv === 'string' ? scopeUrlRefs(sv, uid, ids) : sv;
        if (nsv !== sv) sc = true;
        ns[sk] = nsv;
      }
      if (sc) {
        next.style = ns;
        changed = true;
      }
      continue;
    }
    if (typeof v === 'string') {
      let nv = scopeUrlRefs(v, uid, ids);
      if ((k === 'href' || k === 'xlinkHref') && v.charAt(0) === '#' && ids.has(v.slice(1))) nv = v + '-' + uid;
      if (nv !== v) {
        next[k] = nv;
        changed = true;
      }
    }
  }
  const hasKids = p.children !== undefined;
  const kids = hasKids ? React.Children.map(p.children, c => scopeSvgIds(c, uid, ids)) : undefined;
  if (!changed && !hasKids) return node;
  return hasKids ? React.cloneElement(node, next, kids) : React.cloneElement(node, next);
}
const OktWhite = React.forwardRef(function OktWhite({
  name,
  style,
  children,
  ...rest
}: import('framer-motion').HTMLMotionProps<'div'> & {
  name?: string;
}, ref: React.ForwardedRef<HTMLDivElement>) {
  // Master JSX — parseJSXToNodes walks this once for the icon-set canvas; the
  // canvas merges iconConfig positions onto the parsed vector nodes. When `name`
  // is set this is an INSTANCE: the matching variant renders as a motion.div so
  // the editor's page-level effects bind (forwarded ref for hover/in-view +
  // motion-value styles for scale/rotate/opacity), each inner vector scaled to
  // its share of the card so the in-card layout is preserved.
  const master = <div data-id="root" data-name="Icons" className="rv-style-1u06zdq">
      <div data-id="icon-1" data-name="okestre symbol white" className="rv-style-1k6jk9u"><svg data-id="vector-icon-1-4" data-name="okestre symbol white" viewBox="0 0 156 187" preserveAspectRatio="none" className="rv-style-jkgbm2"><svg data-id="shape-icon-1-1" data-name="Path" x="0" y="29" width="34" height="158" viewBox="0 0 34 158" preserveAspectRatio="none" overflow="visible"><path d="M0.06 -0.286L33.676 -0.286L33.676 158.457L0.06 158.457L0.06 -0.286Z" fill="var(--color-secondary)" stroke="#000000" stroke-width="0" /></svg><svg data-id="shape-icon-1-2" data-name="Path" x="61" y="47" width="34" height="93" viewBox="0 0 34 93" preserveAspectRatio="none" overflow="visible"><path d="M0.066 -0.233L33.682 -0.233L33.682 92.523L0.066 92.523L0.066 -0.233Z" fill="var(--color-secondary)" stroke="#000000" stroke-width="0" /></svg><svg data-id="shape-icon-1-3" data-name="Path" x="122" y="0" width="34" height="167" viewBox="0 0 34 167" preserveAspectRatio="none" overflow="visible"><path d="M0.072 0.388L33.688 0.388L33.688 166.914L0.072 166.914L0.072 0.388Z" fill="var(--color-secondary)" stroke="#000000" stroke-width="0" /></svg></svg></div>
    </div>;
  // Per-mount scope for the svg defs ids of this copy — see scopeSvgIds.
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svgIds = svgIdsIn(master, new Set());
  const scoped = (n: React.ReactNode): React.ReactNode => svgIds.size ? scopeSvgIds(n, uid, svgIds) : n;
  if (!name) return scoped(master);
  const child = React.Children.toArray(master.props.children).find(c => React.isValidElement<import('framer-motion').HTMLMotionProps<'div'> & {
    id?: string;
    children?: React.ReactNode;
    [key: string]: unknown;
  }>(c) && c.props['data-id'] === name);
  if (!React.isValidElement<import('framer-motion').HTMLMotionProps<'div'> & {
    id?: string;
    children?: React.ReactNode;
    [key: string]: unknown;
  }>(child)) return null;
  const config = iconConfig.find(c => c.name === name);
  const userStyle = style ?? {};
  const cleanedUserStyle: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(userStyle)) {
    if (v === '' || v == null) continue;
    cleanedUserStyle[k] = v;
  }
  const mergedStyle = {
    ...(config ? {
      width: `${config.width}px`,
      height: `${config.height}px`
    } : {}),
    ...cleanedUserStyle
  };
  const filledKids = React.Children.map(child.props.children, gc => {
    if (!React.isValidElement<import('framer-motion').HTMLMotionProps<'div'> & {
      id?: string;
      children?: React.ReactNode;
      [key: string]: unknown;
    }>(gc) || gc.type !== 'svg') return gc;
    const gs = gc.props.style || {};
    const sw = parseFloat(String(gs.width)),
      sh = parseFloat(String(gs.height));
    const wPct = config && config.width > 0 && sw > 0 ? `${sw / config.width * 100}%` : '100%';
    const hPct = config && config.height > 0 && sh > 0 ? `${sh / config.height * 100}%` : '100%';
    const placed = {
      ...gs,
      width: wPct,
      height: hPct
    };
    for (const axis of ['left', 'right', 'top', 'bottom'] as const) {
      const raw = gs[axis];
      const total = (axis === 'left' || axis === 'right' ? config?.width : config?.height) ?? 0;
      if (total > 0 && (typeof raw === 'number' || typeof raw === 'string' && /^-?[\d.]+(?:px)?$/.test(raw.trim()))) placed[axis] = `${parseFloat(String(raw)) / total * 100}%`;
    }
    return React.cloneElement(gc, {
      style: placed
    });
  });
  // In the canvas, unresolved page bindings arrive as 'var:…' strings — a
  // STRING ref crashes motion ref-attach (`ref.current` on a string) and string
  // motion-value styles are meaningless. Drop them so the canvas renders the
  // static vector; the live page passes real refs / motion values, untouched.
  const safeRef = ref && typeof ref !== 'string' ? ref : undefined;
  // Motion TRANSFORM props (rotate/scale/x/y/skew) ride on `animate`, not inline
  // style: motion SPRINGS to an `animate` change but applies an inline style
  // change INSTANTLY, so without this a per-variant rotation jumps on the live
  // site instead of animating. On the canvas the NO_ANIMATION MotionConfig
  // wrapper makes them instant. Everything else (position/size) stays inline.
  const MOTION_ANIM: Record<string, number> = {
    rotate: 1,
    rotateX: 1,
    rotateY: 1,
    rotateZ: 1,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    skewX: 1,
    skewY: 1,
    x: 1,
    y: 1,
    z: 1
  };
  const safeStyle: Record<string, unknown> = {};
  const animateProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(mergedStyle)) {
    if (typeof v === 'string' && v.slice(0, 4) === 'var:') continue;
    if (MOTION_ANIM[k]) {
      // The canvas resolves a conditional motion prop to a numeric STRING
      // ('-200.7'); framer-motion won't apply a bare string to `rotate`, so
      // coerce to a number. On the live site it is already a number (no-op).
      animateProps[k] = typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? parseFloat(String(v)) : v;
    } else safeStyle[k] = v;
  }
  const {
    style: _cs,
    children: _cc,
    ...childRest
  } = child.props;
  const animExtra = Object.keys(animateProps).length > 0 ? {
    animate: animateProps as import('framer-motion').TargetAndTransition
  } : {};
  // `layout` so position changes FLIP-animate (the inner has absolute left/top),
  // matching how a normal motion group animates between variants; the tag may
  // already set it, in which case its value wins.
  return React.createElement(motion.div, {
    layout: true,
    ...childRest,
    ...rest,
    ...animExtra,
    ref: safeRef,
    style: safeStyle as import('framer-motion').MotionStyle
  }, React.Children.map(filledKids, scoped));
});
export default withResponsiveProps(OktWhite);
