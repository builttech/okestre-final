'use client';

import * as __rvReact from 'react';
const __rvActiveOwners = new WeakMap<Element, () => void>();
const __rvActiveParents = new Map<string, string>([["default-active", "default"]]);
import React, { useState, useEffect } from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
import { useRevymeLogicProps } from "@/components/__RevymeComponentLogicV2";
import NativeIcon from '@/components/NativeIcon';
const variantConfig = [{
  name: 'default',
  label: 'tab-item',
  x: 0,
  y: 0,
  isPrimary: true
}, {
  name: 'default-hover',
  label: 'tab-item - Hover',
  x: 0,
  y: 64,
  interactionType: 'hover',
  parentVariant: 'default'
}, {
  name: 'default-active',
  label: 'tab-item - Active',
  x: 0,
  y: 128,
  interactionType: 'active',
  parentVariant: 'default'
}];
const frameMxl76ep13Variants = {
  default: {
    paddingRight: 'var(--space-2xs)',
    paddingLeft: 'var(--space-2xs)',
    paddingTop: 'var(--space-2xs)',
    paddingBottom: 'var(--space-2xs)',
    borderRadius: 'var(--radius-xs)',
    backgroundColor: 'var(--color-surface-muted)',
    cursor: 'pointer'
  },
  'default-hover': {
    paddingRight: 'var(--space-2xs)',
    paddingLeft: 'var(--space-2xs)',
    paddingTop: 'var(--space-2xs)',
    paddingBottom: 'var(--space-2xs)',
    borderRadius: 'var(--radius-xs)',
    backgroundColor: 'var(--color-surface-muted)',
    cursor: 'pointer'
  },
  'default-active': {
    paddingRight: 'var(--space-2xs)',
    paddingLeft: 'var(--space-2xs)',
    paddingTop: 'var(--space-2xs)',
    paddingBottom: 'var(--space-2xs)',
    borderRadius: 'var(--radius-xs)',
    backgroundColor: 'var(--color-surface-muted)',
    cursor: 'pointer'
  }
};
const frameMxl77a385Variants = {
  default: {
    backgroundColor: 'var(--color-surface-muted)',
    borderRadius: 'var(--radius-xs)',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    alignSelf: 'stretch',
    paddingTop: 'var(--space-md)',
    paddingBottom: 'var(--space-md)'
  },
  'default-hover': {
    backgroundColor: 'var(--color-surface)',
    borderRadius: 'var(--radius-xs)',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    alignSelf: 'stretch',
    paddingTop: 'var(--space-md)',
    paddingBottom: 'var(--space-md)'
  },
  'default-active': {
    backgroundColor: 'var(--color-surface)',
    borderRadius: 'var(--radius-xs)',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    alignSelf: 'stretch',
    paddingTop: 'var(--space-md)',
    paddingBottom: 'var(--space-md)'
  }
};
const spanMxl7644w1Variants = {
  default: {
    flex: '0 0 auto',
    fontFamily: 'var(--typo-h4-font)',
    fontWeight: 'var(--typo-h4-weight)',
    fontSize: 'var(--typo-h4-size)',
    letterSpacing: 'var(--typo-h4-spacing)',
    lineHeight: 'var(--typo-h4-line-height)',
    color: 'var(--typo-h4-color)',
    textTransform: 'var(--typo-h4-transform)',
    textDecoration: 'var(--typo-h4-decoration)',
    textShadow: 'var(--typo-h4-shadow)',
    display: 'flex',
    paddingLeft: '0px',
    paddingRight: '0px',
    paddingTop: '0px',
    paddingBottom: '0px'
  },
  'default-hover': {
    flex: '0 0 auto',
    fontFamily: 'var(--typo-h4-font)',
    fontWeight: 'var(--typo-h4-weight)',
    fontSize: 'var(--typo-h4-size)',
    letterSpacing: 'var(--typo-h4-spacing)',
    lineHeight: 'var(--typo-h4-line-height)',
    color: 'var(--typo-h4-color)',
    textTransform: 'var(--typo-h4-transform)',
    textDecoration: 'var(--typo-h4-decoration)',
    textShadow: 'var(--typo-h4-shadow)',
    display: 'flex',
    paddingLeft: '0px',
    paddingRight: '0px',
    paddingTop: '0px',
    paddingBottom: '0px'
  },
  'default-active': {
    flex: '0 0 auto',
    fontFamily: 'var(--typo-h4-font)',
    fontWeight: 'var(--typo-h4-weight)',
    fontSize: 'var(--typo-h4-size)',
    letterSpacing: 'var(--typo-h4-spacing)',
    lineHeight: 'var(--typo-h4-line-height)',
    color: 'var(--color-text)',
    textTransform: 'var(--typo-h4-transform)',
    textDecoration: 'var(--typo-h4-decoration)',
    textShadow: 'var(--typo-h4-shadow)',
    display: 'flex',
    paddingLeft: '0px',
    paddingRight: '0px',
    paddingTop: '0px',
    paddingBottom: '0px'
  }
};
const frameMxl7jtt97Variants = {
  default: {
    borderRadius: 'var(--radius-xxs)',
    borderWidth: 'var(--border-default-width)',
    borderStyle: 'var(--border-default-style)',
    borderColor: 'var(--border-default-color)',
    backgroundColor: 'var(--color-surface-muted)'
  },
  'default-hover': {
    borderRadius: 'var(--radius-xxs)',
    borderWidth: 'var(--border-default-width)',
    borderStyle: 'var(--border-default-style)',
    borderColor: 'var(--border-default-color)',
    backgroundColor: 'var(--color-surface-muted)'
  },
  'default-active': {
    borderRadius: 'var(--radius-xxs)',
    borderWidth: 'var(--border-default-width)',
    borderStyle: 'var(--border-default-style)',
    borderColor: 'var(--border-default-color)',
    backgroundColor: 'var(--color-surface-muted)'
  }
};
const spanMxl77hwt6Variants = {
  default: {
    fontFamily: 'var(--typo-code-font)',
    fontWeight: 'var(--typo-code-weight)',
    color: 'var(--typo-code-color)',
    textTransform: 'var(--typo-code-transform)',
    textDecoration: 'var(--typo-code-decoration)',
    textShadow: 'var(--typo-code-shadow)',
    fontSize: 'var(--typo-code-size)',
    letterSpacing: 'var(--typo-code-spacing)',
    lineHeight: 'var(--typo-code-line-height)',
    paddingLeft: '0px',
    paddingRight: '0px',
    display: 'flex',
    paddingTop: '0px',
    paddingBottom: '0px',
    left: '21.3867%',
    top: '3.1250%',
    textAlign: 'center'
  },
  'default-hover': {
    fontFamily: 'var(--typo-code-font)',
    fontWeight: 'var(--typo-code-weight)',
    color: 'var(--typo-code-color)',
    textTransform: 'var(--typo-code-transform)',
    textDecoration: 'var(--typo-code-decoration)',
    textShadow: 'var(--typo-code-shadow)',
    fontSize: 'var(--typo-code-size)',
    letterSpacing: 'var(--typo-code-spacing)',
    lineHeight: 'var(--typo-code-line-height)',
    paddingLeft: '0px',
    paddingRight: '0px',
    display: 'flex',
    paddingTop: '0px',
    paddingBottom: '0px',
    left: '21.3867%',
    top: '3.1250%',
    textAlign: 'center'
  },
  'default-active': {
    fontFamily: 'var(--typo-code-font)',
    fontWeight: 'var(--typo-code-weight)',
    color: 'var(--typo-code-color)',
    textTransform: 'var(--typo-code-transform)',
    textDecoration: 'var(--typo-code-decoration)',
    textShadow: 'var(--typo-code-shadow)',
    fontSize: 'var(--typo-code-size)',
    letterSpacing: 'var(--typo-code-spacing)',
    lineHeight: 'var(--typo-code-line-height)',
    paddingLeft: '0px',
    paddingRight: '0px',
    display: 'flex',
    paddingTop: '0px',
    paddingBottom: '0px',
    left: '21.3867%',
    top: '3.1250%',
    textAlign: 'center'
  }
};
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
function TabItem({
  style,
  initialVariant = 'default',
  content = "Publicado",
  content1 = "5",
  hide = false,
  hide1 = false,
  iconData = "%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M9.671%204.136a2.34%202.34%200%200%201%204.659%200a2.34%202.34%200%200%200%203.319%201.915a2.34%202.34%200%200%201%202.33%204.033a2.34%202.34%200%200%200%200%203.831a2.34%202.34%200%200%201-2.33%204.033a2.34%202.34%200%200%200-3.319%201.915a2.34%202.34%200%200%201-4.659%200a2.34%202.34%200%200%200-3.32-1.915a2.34%202.34%200%200%201-2.33-4.033a2.34%202.34%200%200%200%200-3.831A2.34%202.34%200%200%201%206.35%206.051a2.34%202.34%200%200%200%203.319-1.915%22%2F%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2212%22%20r%3D%223%22%2F%3E%3C%2Fg%3E",
  __revymeLogicId = "",
  ...rest
}: {
  style?: React.CSSProperties;
  initialVariant?: string;
  [key: string]: any;
  __revymeLogicId?: string;
  content?: string;
  content1?: string;
  hide?: boolean;
  hide1?: boolean;
  iconData?: string;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  const [variant, setVariant] = useState(initialVariant);
  const _logic = useRevymeLogicProps(["initialVariant", "content", "content1", "hide", "hide1", "iconData"], undefined);
  const __rvActiveRoot = __rvReact.useRef<HTMLElement | null>(null);
  const __rvActiveRef = __rvReact.useCallback((node: HTMLElement | null) => {
    __rvActiveRoot.current = node;
    return _logic.ref(node);
  }, [_logic.ref]);
  __rvReact.useLayoutEffect(() => {
    const normal = __rvActiveParents.get(variant);
    let parent = __rvActiveRoot.current?.parentElement;
    while (parent?.tagName === 'SPAN' && parent.style.display === 'contents' && !parent.hasAttribute('data-id')) parent = parent.parentElement;
    if (_logic.exclusive || !parent || !normal) return;
    const reset = () => setVariant(current => current === variant ? normal : current);
    __rvActiveOwners.get(parent)?.();
    __rvActiveOwners.set(parent, reset);
    return () => {
      if (__rvActiveOwners.get(parent) === reset) __rvActiveOwners.delete(parent);
    };
  }, [variant, _logic.exclusive]);
  initialVariant = _logic.read("initialVariant", initialVariant);
  /* @okestre-exclusive:start */
  useEffect(() => {
    setVariant(initialVariant);
  }, [initialVariant]);
  useEffect(() => {
    if (_logic.exclusive && variant !== initialVariant) setVariant(initialVariant);
  }, [_logic.exclusive, variant, initialVariant]);
  /* @okestre-exclusive:end */

  content = _logic.read("content", content);
  content1 = _logic.read("content1", content1);
  hide = _logic.read("hide", hide);
  hide1 = _logic.read("hide1", hide1);
  iconData = _logic.read("iconData", iconData);
  return <LayoutGroup>
    <motion.div aria-pressed={__rvActiveParents.has(variant)} onTap={() => {
      if (__rvActiveParents.has(variant)) return;
      const _n = variant === 'default' ? 'default-active' : variant === 'default-hover' ? 'default-active' : variant === 'default-active' ? 'default' : null;
      if (_n) setVariant(_n);
    }} onHoverEnd={() => {
      const _n = variant === 'default-hover' ? 'default' : null;
      if (_n) setVariant(_n);
    }} onHoverStart={() => {
      const _n = variant === 'default' ? 'default-hover' : null;
      if (_n) setVariant(_n);
    }} layout={true} data-id="frame-mxl76ep1-3" {...rest} data-mroot="frame-mxl76ep1-3" variants={frameMxl76ep13Variants} initial={['default', initialVariant]} data-name="tab-item-active" style={{
      contain: 'layout paint',
      willChange: 'transform',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 'min-content',
      overflow: 'hidden',
      position: 'absolute',
      order: '0',
      flex: '0 0 auto',
      flexDirection: 'row',
      paddingRight: "var(--space-2xs)",
      paddingLeft: "var(--space-2xs)",
      paddingTop: "var(--space-2xs)",
      paddingBottom: "var(--space-2xs)",
      borderRadius: 'var(--radius-xs)',
      backgroundColor: 'var(--color-surface-muted)',
      height: '40px',
      cursor: 'pointer',
      ...style
    }} ref={__rvActiveRef} data-revyme-logic-id={__revymeLogicId} animate={['default', variant]} role="button" tabIndex={0} onPointerDownCapture={e => {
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
        
  
        <motion.div layout={true} data-id="frame-mxl77a38-5" variants={frameMxl77a385Variants} initial={['default', initialVariant]} data-name="Item" animate={['default', variant]} className="rv-style-12qpvez">
        
        
    
    
    <motion.div layout={true} data-id="frame-mxl8k2g5-2" data-name="icon" style={{
          display: hide ? "none" : "",
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: 'min-content',
          height: 'min-content',
          overflow: 'visible',
          position: 'relative',
          order: '0',
          flex: '0 0 auto'
        }}>
    
    <NativeIcon color={variant === 'default-active' ? 'var(--color-text-muted)' : 'var(--color-text)'} data-id="NativeIcon-mxl7sd2o-b" layout={true} data-name="a-arrow-down" iconName="a-arrow-down" iconData={iconData} style={{
            flex: "0 0 auto",
            position: "relative",
            order: "0",
            height: '14px',
            width: '14px',
            display: ""
          }}></NativeIcon>
    </motion.div><motion.div layout={true} data-id="frame-mxl7lthn-8" data-name="Frame" className="rv-style-1oabr1g">
        <motion.h4 layout={true} data-id="span-mxl7644w-1" variants={spanMxl7644w1Variants} initial={['default', initialVariant]} data-name="title" animate={['default', variant]} className="rv-style-bltkbj">{content}</motion.h4>
      </motion.div>
      
        
        <motion.div layout={true} data-id="frame-mxl7jtt9-7" variants={frameMxl7jtt97Variants} initial={['default', initialVariant]} data-name="counter" style={{
          display: hide1 ? "none" : "",
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          position: 'relative',
          flex: '0 0 auto',
          width: '16px',
          height: '16px',
          borderRadius: 'var(--radius-xxs)',
          borderWidth: "var(--border-default-width)",
          borderStyle: "var(--border-default-style)",
          borderColor: "var(--border-default-color)",
          order: '2',
          backgroundColor: 'var(--color-surface-muted)',
          flexDirection: 'column'
        }} animate={['default', variant]}>
        <motion.p layout={true} data-id="span-mxl77hwt-6" variants={spanMxl77hwt6Variants} initial={['default', initialVariant]} data-name="Projetos" animate={['default', variant]} className="rv-style-11ihotp">{content1}</motion.p>
      </motion.div></motion.div>
      
        </motion.div>
    </LayoutGroup>;
}
export default withResponsiveProps(TabItem);
