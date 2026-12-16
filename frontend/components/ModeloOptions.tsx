'use client';

import * as __rvReact from 'react';
const __rvActiveOwners = new WeakMap<Element, () => void>();
const __rvActiveParents = new Map<string, string>([["default-active", "default"]]);
import React, { useState, useEffect } from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
import NativeIcon from '@/components/NativeIcon';
const variantConfig = [{
  name: 'default',
  label: 'modelOptions',
  x: 0,
  y: -16,
  isPrimary: true
}, {
  name: 'default-hover',
  label: 'modelOptions - Hover',
  x: 0,
  y: 56,
  interactionType: 'hover',
  parentVariant: 'default'
}, {
  name: 'default-active',
  label: 'modelOptions - Active',
  x: 0,
  y: 128,
  interactionType: 'active',
  parentVariant: 'default'
}, {
  name: 'default-disabled',
  label: 'modelOptions - Disabled',
  x: 0,
  y: 184,
  interactionType: 'disabled',
  parentVariant: 'default'
}];
const connections = [{
  from: 'default',
  to: 'default-hover',
  trigger: 'mouseEnter'
}, {
  from: 'default-hover',
  to: 'default',
  trigger: 'mouseLeave'
}, {
  from: 'default',
  to: 'default-active',
  trigger: 'click'
}, {
  from: 'default-hover',
  to: 'default-active',
  trigger: 'click'
}, {
  from: 'default-active',
  to: 'default',
  trigger: 'click'
}];
const detMxkygj75HVariants = {
  default: {
    backgroundColor: 'transparent',
    cursor: 'pointer',
    paddingTop: '0px',
    paddingRight: 'var(--space-xs)',
    paddingBottom: '0px',
    paddingLeft: 'var(--space-xs)',
    minHeight: '35px'
  },
  'default-hover': {
    backgroundColor: 'var(--color-surface-muted)'
  },
  'default-active': {
    backgroundColor: 'var(--color-surface-muted)'
  },
  'default-disabled': {
    backgroundColor: 'transparent',
    cursor: 'no-drop'
  }
};
const frameMxkzcbha1Variants = {
  default: {
    flex: '1 0 0px',
    alignSelf: 'auto'
  },
  'default-disabled': {
    alignSelf: 'stretch',
    flex: '1 0 0px'
  }
};
const detMxkygj75IVariants = {
  default: {
    backgroundColor: 'var(--color-surface-muted)'
  },
  'default-hover': {
    backgroundColor: 'var(--color-surface)'
  },
  'default-active': {
    backgroundColor: 'var(--color-surface)'
  },
  'default-disabled': {
    backgroundColor: 'var(--color-surface-muted)'
  }
};
function ModeloOptions({
  style,
  initialVariant = 'default',
  content = "gpt-5.6-luna",
  ...rest
}: {
  style?: React.CSSProperties;
  initialVariant?: string;
  [key: string]: any;
  content?: string;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  const [variant, setVariant] = useState(initialVariant);
  const __rvActiveRoot = __rvReact.useRef<HTMLElement | null>(null);
  __rvReact.useLayoutEffect(() => {
    const normal = __rvActiveParents.get(variant);
    let parent = __rvActiveRoot.current?.parentElement;
    while (parent?.tagName === 'SPAN' && parent.style.display === 'contents' && !parent.hasAttribute('data-id')) parent = parent.parentElement;
    if (!parent || !normal) return;
    const reset = () => setVariant(current => current === variant ? normal : current);
    __rvActiveOwners.get(parent)?.();
    __rvActiveOwners.set(parent, reset);
    return () => {
      if (__rvActiveOwners.get(parent) === reset) __rvActiveOwners.delete(parent);
    };
  }, [variant]);
  useEffect(() => {
    setVariant(initialVariant);
  }, [initialVariant]);
  return <LayoutGroup>
    <motion.button ref={node => {
      __rvActiveRoot.current = node;
    }} aria-pressed={__rvActiveParents.has(variant)} onTap={() => {
      if (__rvActiveParents.has(variant)) return;
      const _n = variant === 'default' ? 'default-active' : variant === 'default-hover' ? 'default-active' : variant === 'default-active' ? 'default' : null;
      if (_n) setVariant(_n);
    }} onHoverEnd={() => {
      const _n = variant === 'default-hover' ? 'default' : null;
      if (_n) setVariant(_n);
    }} onHoverStart={() => {
      const _n = variant === 'default' ? 'default-hover' : null;
      if (_n) setVariant(_n);
    }} layout={true} data-id="det-mxkygj75-h" variants={detMxkygj75HVariants} {...rest} data-mroot="det-mxkygj75-h" data-name="modelOptions" type="button" style={{
      width: '358px',
      height: 'auto',
      position: 'absolute',
      order: '2',
      flex: '0 0 auto',
      display: 'flex',
      alignItems: 'center',
      gap: 'var(--space-md)',
      border: '0px',
      minHeight: '35px',
      boxSizing: 'border-box',
      textAlign: 'left',
      color: 'var(--color-text)',
      backgroundColor: 'transparent',
      cursor: 'pointer',
      font: 'inherit',
      borderRadius: 'var(--radius-xs)',
      justifyContent: 'space-between',
      paddingTop: "0px",
      paddingRight: "var(--space-xs)",
      paddingBottom: "0px",
      paddingLeft: "var(--space-xs)",
      ...style
    }} initial={['default', initialVariant]} animate={['default', variant]} inert={["default-disabled"].includes(variant)} aria-disabled={["default-disabled"].includes(variant)} onPointerDownCapture={e => {
      if (e.isPrimary && e.pointerType && e.button === 0 && !e.defaultPrevented && !e.currentTarget.closest("[inert],[disabled],[aria-disabled=true]") && (e.target as Element).closest("button,a[href],input,textarea,select,[contenteditable=true],[tabindex]") === e.currentTarget) {
        const prior = e.currentTarget.ownerDocument.activeElement;
        if (prior instanceof HTMLElement && prior.matches("[data-id]:is(button,[tabindex])") && (prior !== e.currentTarget || prior.matches(":focus-visible"))) prior.blur();
      }
    }} onKeyDown={e => {
      if (e.defaultPrevented || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.currentTarget.closest('[inert],[disabled],[aria-disabled=true]')) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        if (e.key === ' ') e.currentTarget.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true,
          isPrimary: true
        }));
      }
    }} onKeyUp={e => {
      if (e.defaultPrevented || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.currentTarget.closest('[inert],[disabled],[aria-disabled=true]')) return;
      if (e.key === ' ') {
        e.preventDefault();
        e.currentTarget.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true,
          isPrimary: true
        }));
      }
    }}>
                                        
                
                
    <motion.div layout={true} data-id="frame-mxkzcbha-1" variants={frameMxkzcbha1Variants} initial={['default', initialVariant]} animate={['default', variant]} data-name="Frame" className="rv-style-9m08s6">
      
    <motion.h4 layout={true} data-id="det-mxkygj76-l" data-name="Nome do modelo" className="rv-style-12ofxi">{content}

        </motion.h4>
  
    <motion.div layout={true} data-id="det-mxkygj75-i" variants={detMxkygj75IVariants} initial={['default', initialVariant]} animate={['default', variant]} data-name="Frame" className="rv-style-12x7x3y">
                
    <NativeIcon color="var(--color-secondary)" strokeWidth={1.75} data-id="NativeIcon-mxkztvvf-5" layout={true} data-name="astroid" iconName="astroid" iconData="%3Cpath%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%20d%3D%22M12.983%2021.186a1%201%200%200%201-1.966%200a10%2010%200%200%200-8.203-8.203a1%201%200%200%201%200-1.966a10%2010%200%200%200%208.203-8.203a1%201%200%200%201%201.966%200a10%2010%200%200%200%208.203%208.203a1%201%200%200%201%200%201.966a10%2010%200%200%200-8.203%208.203%22%2F%3E" style={{
            flex: '0 0 auto',
            position: 'relative',
            order: '0',
            height: '14px',
            width: '14px'
          }}></NativeIcon>              </motion.div>
  </motion.div>
    </motion.button>
    </LayoutGroup>;
}
export default withResponsiveProps(ModeloOptions);
