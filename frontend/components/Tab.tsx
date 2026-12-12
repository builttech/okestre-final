'use client';

/** @structuredVariables {"repetidor":{"kind":"repeater","fields":[{"name":"iconData","label":"Ícone","type":"nativeIcon","default":"%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cellipse%20cx%3D%2212%22%20cy%3D%225%22%20rx%3D%229%22%20ry%3D%223%22%2F%3E%3Cpath%20d%3D%22M3%205v14a9%203%200%200%200%2018%200V5%22%2F%3E%3Cpath%20d%3D%22M3%2012a9%203%200%200%200%2018%200%22%2F%3E%3C%2Fg%3E"},{"name":"content","label":"Titulo","type":"plainText","default":"Todos"},{"name":"content1","label":"Contador","type":"plainText","default":"2"},{"name":"hide","label":"Hide","type":"toggle","default":true}],"targets":["frame-mxjvsfz8-3"]}} */
import { useState as __okestreRepeatUseState } from "react";
import React, { useState, useEffect } from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
const variantConfig = [{
  name: 'default',
  label: 'default',
  x: 0,
  y: 0,
  isPrimary: true
}, {
  name: 'variant-1',
  label: 'active',
  x: 109,
  y: 0
}, {
  name: 'default-hover',
  label: 'tab - Hover',
  x: 0,
  y: 56,
  interactionType: 'hover',
  parentVariant: 'default'
}];
const frameMxjvs2992Variants = {
  default: {
    alignSelf: 'stretch',
    paddingRight: 'var(--space-2xs)',
    paddingLeft: 'var(--space-2xs)',
    paddingTop: 'var(--space-2xs)',
    paddingBottom: 'var(--space-2xs)',
    backgroundColor: 'var(--color-surface-muted)',
    borderRadius: 'var(--radius-xs)',
    cursor: 'pointer'
  },
  'default-hover': {
    alignSelf: 'stretch',
    paddingRight: 'var(--space-2xs)',
    paddingLeft: 'var(--space-2xs)',
    paddingTop: 'var(--space-2xs)',
    paddingBottom: 'var(--space-2xs)',
    backgroundColor: 'var(--color-surface-muted)',
    borderRadius: 'var(--radius-xs)'
  }
};
const frameMxjvsfz83Variants = {
  default: {
    backgroundColor: 'var(--color-surface-muted)',
    flex: '0 0 auto',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    borderRadius: 'var(--radius-xs)',
    alignSelf: 'stretch',
    contain: 'layout paint',
    willChange: 'transform',
    display: 'flex',
    overflow: 'hidden',
    order: '0'
  },
  'variant-1': {
    backgroundColor: 'var(--color-surface)',
    contain: 'layout paint',
    willChange: 'transform',
    display: 'flex',
    overflow: 'hidden',
    order: 0,
    flex: '0 0 auto',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    borderRadius: 'var(--radius-xs)',
    alignSelf: 'stretch'
  },
  'default-hover': {
    backgroundColor: 'var(--color-surface)',
    flex: '0 0 auto',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    borderRadius: 'var(--radius-xs)',
    alignSelf: 'stretch'
  }
};
const frameMxjvrr041Variants = {
  default: {
    color: 'var(--typo-h4-color)',
    display: 'flex',
    fontFamily: 'var(--typo-h4-font)',
    fontWeight: 'var(--typo-h4-weight)',
    textTransform: 'var(--typo-h4-transform)',
    textDecoration: 'var(--typo-h4-decoration)',
    textShadow: 'var(--typo-h4-shadow)',
    fontSize: 'var(--typo-h4-size)',
    letterSpacing: 'var(--typo-h4-spacing)',
    lineHeight: 'var(--typo-h4-line-height)'
  },
  'default-hover': {
    color: 'var(--typo-h4-color)',
    display: 'flex',
    fontFamily: 'var(--typo-h4-font)',
    fontWeight: 'var(--typo-h4-weight)',
    textTransform: 'var(--typo-h4-transform)',
    textDecoration: 'var(--typo-h4-decoration)',
    textShadow: 'var(--typo-h4-shadow)',
    fontSize: 'var(--typo-h4-size)',
    letterSpacing: 'var(--typo-h4-spacing)',
    lineHeight: 'var(--typo-h4-line-height)'
  }
};
const frameMxjvydex7Variants = {
  default: {
    paddingRight: 'var(--space-xs)',
    paddingLeft: 'var(--space-xs)',
    borderRadius: 'var(--radius-xs)',
    aspectRatio: '1.00098 / 1',
    borderWidth: 'var(--border-default-width)',
    borderStyle: 'var(--border-default-style)',
    borderColor: 'var(--border-default-color)',
    backgroundColor: 'var(--color-surface)',
    paddingTop: 'var(--space-xs)',
    paddingBottom: 'var(--space-xs)'
  },
  'default-hover': {
    paddingRight: 'var(--space-2xs)',
    paddingLeft: 'var(--space-2xs)',
    borderRadius: 'var(--radius-xs)',
    aspectRatio: '1.00098 / 1',
    borderWidth: 'var(--border-default-width)',
    borderStyle: 'var(--border-default-style)',
    borderColor: 'var(--border-default-color)',
    backgroundColor: 'var(--color-surface)'
  }
};
const pMxjvxza66Variants = {
  default: {
    fontFamily: 'var(--typo-overline-font)',
    fontWeight: 'var(--typo-overline-weight)',
    color: 'var(--typo-overline-color)',
    textTransform: 'var(--typo-overline-transform)',
    textDecoration: 'var(--typo-overline-decoration)',
    textShadow: 'var(--typo-overline-shadow)',
    fontSize: 'var(--typo-overline-size)',
    letterSpacing: 'var(--typo-overline-spacing)',
    lineHeight: 'var(--typo-overline-line-height)',
    left: '1px',
    top: '0px',
    paddingTop: '0px',
    paddingBottom: '0px'
  },
  'default-hover': {
    fontFamily: 'var(--typo-overline-font)',
    fontWeight: 'var(--typo-overline-weight)',
    color: 'var(--typo-overline-color)',
    textTransform: 'var(--typo-overline-transform)',
    textDecoration: 'var(--typo-overline-decoration)',
    textShadow: 'var(--typo-overline-shadow)',
    fontSize: 'var(--typo-overline-size)',
    letterSpacing: 'var(--typo-overline-spacing)',
    lineHeight: 'var(--typo-overline-line-height)',
    left: '22.1208%',
    top: '0px'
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
  to: 'variant-1',
  trigger: 'click'
}];
function Tab({
  style,
  initialVariant = 'default',
  iconData = "%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cellipse%20cx%3D%2212%22%20cy%3D%225%22%20rx%3D%229%22%20ry%3D%223%22%2F%3E%3Cpath%20d%3D%22M3%205v14a9%203%200%200%200%2018%200V5%22%2F%3E%3Cpath%20d%3D%22M3%2012a9%203%200%200%200%2018%200%22%2F%3E%3C%2Fg%3E",
  content = "Todos",
  content1 = "2",
  hide = false,
  repetidor = [{
    iconData: "%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cellipse%20cx%3D%2212%22%20cy%3D%225%22%20rx%3D%229%22%20ry%3D%223%22%2F%3E%3Cpath%20d%3D%22M3%205v14a9%203%200%200%200%2018%200V5%22%2F%3E%3Cpath%20d%3D%22M3%2012a9%203%200%200%200%2018%200%22%2F%3E%3C%2Fg%3E",
    content: "Todos",
    content1: "2",
    hide: true,
    __itemKey: "ee4cfe8f-31f3-4de5-8506-48fc956dfb57"
  }],
  ...rest
}: {
  style?: React.CSSProperties;
  initialVariant?: string;
  [key: string]: any;
  iconData?: string;
  content?: string;
  content1?: string;
  hide?: boolean;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  const [variant, setVariant] = useState(initialVariant);
  useEffect(() => {
    setVariant(initialVariant);
  }, [initialVariant]);
  const [__okestreRepeatVariants, __okestreSetRepeatVariants] = __okestreRepeatUseState<Record<string, {
    base: string;
    value: string;
  }>>({});
  const __okestreRepeatBase = (candidate: unknown) => typeof candidate === "string" && candidate.length > 0 && variantConfig.some((v: any) => v.name === candidate) ? candidate : initialVariant;
  const __okestreRepeatVariantFor = (key: string, base: string) => __okestreRepeatVariants[key]?.base === base ? __okestreRepeatVariants[key].value : base;
  const __okestreRepeatVariantSet = (key: string, base: string, next: any) => __okestreSetRepeatVariants(previous => ({
    ...previous,
    [key]: {
      base,
      value: typeof next === "function" ? next(previous[key]?.base === base ? previous[key].value : base) : next
    }
  }));
  return <LayoutGroup>
    <motion.div layout={true} data-id="frame-mxjvs299-2" {...rest} data-mroot="frame-mxjvs299-2" variants={frameMxjvs2992Variants} initial={['default', initialVariant]} data-name="active" style={{
      display: 'flex',
      width: 'min-content',
      overflow: 'hidden',
      position: 'absolute',
      order: '0',
      flex: '0 0 auto',
      alignSelf: 'stretch',
      paddingRight: "var(--space-2xs)",
      paddingLeft: "var(--space-2xs)",
      paddingTop: "var(--space-2xs)",
      paddingBottom: "var(--space-2xs)",
      backgroundColor: 'var(--color-surface-muted)',
      borderRadius: "var(--radius-xs)",
      height: '32px',
      flexDirection: 'row',
      gap: 'var(--space-sm)',
      cursor: 'pointer',
      alignItems: 'flex-start',
      justifyContent: 'flex-start',
      ...style
    }} animate={['default', variant]}>
        
  
        {repetidor.map((_repeatItem, _repeatIndex) => {
        const __okestreItemBase = __okestreRepeatBase(_repeatItem.__variant);
        const variant = __okestreRepeatVariantFor(JSON.stringify(["repetidor", _repeatItem.__itemKey ?? "index:" + _repeatIndex]), __okestreItemBase);
        const setVariant = (next: any) => __okestreRepeatVariantSet(JSON.stringify(["repetidor", _repeatItem.__itemKey ?? "index:" + _repeatIndex]), __okestreItemBase, next);
        const initialVariant = __okestreRepeatVariantFor(JSON.stringify(["repetidor", _repeatItem.__itemKey ?? "index:" + _repeatIndex]), __okestreItemBase);
        return <motion.div onTap={() => {
          const _n = variant === 'default' ? 'variant-1' : null;
          if (_n) setVariant(_n);
        }} onHoverEnd={() => {
          const _n = variant === 'default-hover' ? 'default' : null;
          if (_n) setVariant(_n);
        }} onHoverStart={() => {
          const _n = variant === 'default' ? 'default-hover' : null;
          if (_n) setVariant(_n);
        }} layout={true} data-id="frame-mxjvsfz8-3" variants={frameMxjvsfz83Variants} initial={['default', initialVariant]} data-name="item" key={_repeatItem.__itemKey ?? _repeatIndex} animate={['default', variant]} className="rv-style-1w0id8u">
        <motion.h4 layout={true} data-id="frame-mxjvrr04-1" variants={frameMxjvrr041Variants} initial={['default', initialVariant]} data-name="Text" animate={['default', variant]} className="rv-style-gegfru">{_repeatItem.content}</motion.h4>
      
    
    
    <motion.div layout={true} data-id="frame-mxjvydex-7" variants={frameMxjvydex7Variants} initial={['default', initialVariant]} data-name="number" style={{
            display: _repeatItem.hide ?? true ? "none" : "",
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            position: 'relative',
            order: '2',
            flex: '0 0 auto',
            paddingRight: "var(--space-xs)",
            paddingLeft: "var(--space-xs)",
            borderRadius: 'var(--radius-xs)',
            aspectRatio: '1.00098 / 1',
            borderWidth: "var(--border-default-width)",
            borderStyle: "var(--border-default-style)",
            borderColor: "var(--border-default-color)",
            backgroundColor: 'var(--color-surface)',
            paddingTop: "var(--space-xs)",
            paddingBottom: "var(--space-xs)",
            height: 'min-content',
            width: '19px'
          }} animate={['default', variant]} key="frame-mxjvydex-7">
    <motion.p layout={true} data-id="p-mxjvxza6-6" variants={pMxjvxza66Variants} initial={['default', initialVariant]} data-name="Text" animate={['default', variant]} className="rv-style-1niv7c6">{_repeatItem.content1}</motion.p>
  </motion.div></motion.div>;
      })}
      </motion.div>
    </LayoutGroup>;
}
export default withResponsiveProps(Tab);
