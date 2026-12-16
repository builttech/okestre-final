'use client';

import React from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
import ItemAside from '@/components/ItemAside';
import OktWhite from '@/icons/OktWhite';
import ThemeToggle from '@/components/ThemeToggle';
const variantConfig = [{
  name: 'default',
  label: 'asider',
  x: 0,
  y: 0,
  isPrimary: true
}];
const dupMx58rlvq3Variants = {
  default: {
    paddingTop: 'var(--space-lg)',
    paddingBottom: 'var(--space-lg)',
    backgroundColor: 'var(--color-surface)',
    borderRadius: 'var(--radius-sm)'
  }
};
function __applyInstanceSize(variants: Record<string, import('framer-motion').TargetAndTransition>, w: string | number | undefined, h: string | number | undefined) {
  if (w === undefined && h === undefined) return variants;
  const out: Record<string, import('framer-motion').TargetAndTransition> = {};
  for (const k in variants) {
    out[k] = {
      ...variants[k],
      ...(w !== undefined ? {
        width: w
      } : {}),
      ...(h !== undefined ? {
        height: h
      } : {})
    };
  }
  return out;
}
function Asider({
  style,
  initialVariant = 'default',
  ...rest
}: {
  style?: React.CSSProperties;
  initialVariant?: string;
  [key: string]: any;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  const {
    width: __instW,
    height: __instH,
    ...__instStyle
  } = style ?? {};
  return <LayoutGroup>
    <motion.div layoutScroll={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky'} layout={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky' ? "size" : true} data-id="dup-mx58rlvq-3" variants={__applyInstanceSize(dupMx58rlvq3Variants, __instW, __instH)} initial={['default', initialVariant]} animate={['default', initialVariant]} {...rest} data-mroot="dup-mx58rlvq-3" data-name="asider" style={{
      position: 'absolute',
      height: '836px',
      borderRadius: 'var(--radius-sm)',
      overflow: 'hidden',
      flex: "0 0 auto",
      alignSelf: 'stretch',
      display: "flex",
      flexDirection: "column",
      order: "0",
      alignItems: "center",
      paddingTop: "var(--space-lg)",
      gap: 'var(--space-md)',
      width: 'var(--width-colapsad)',
      paddingBottom: "var(--space-lg)",
      backgroundColor: 'var(--color-surface)',
      ...__instStyle
    }}>
      
              
        
    
    <ItemAside data-id="frame-mxj3q4pc-7" layout={true} data-name="item-aside" style={{
        flex: '0 0 auto',
        position: 'relative',
        width: '36px',
        order: '1'
      }} />
    <ItemAside iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M9.671%204.136a2.34%202.34%200%200%201%204.659%200a2.34%202.34%200%200%200%203.319%201.915a2.34%202.34%200%200%201%202.33%204.033a2.34%202.34%200%200%200%200%203.831a2.34%202.34%200%200%201-2.33%204.033a2.34%202.34%200%200%200-3.319%201.915a2.34%202.34%200%200%201-4.659%200a2.34%202.34%200%200%200-3.32-1.915a2.34%202.34%200%200%201-2.33-4.033a2.34%202.34%200%200%200%200-3.831A2.34%202.34%200%200%201%206.35%206.051a2.34%202.34%200%200%200%203.319-1.915%22%2F%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2212%22%20r%3D%223%22%2F%3E%3C%2Fg%3E" data-id="ItemAside-mxj4875h-8" layout={true} data-name="item-aside" style={{
        flex: '0 0 auto',
        position: 'relative',
        width: '36px',
        order: '2'
      }}></ItemAside>      
        
    <ItemAside data-id="ItemAside-mxj493v8-9" layout={true} data-name="item-aside" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M8%202v3m8-3v3%22%2F%3E%3Crect%20width%3D%2218%22%20height%3D%2218%22%20x%3D%223%22%20y%3D%223%22%20rx%3D%222%22%2F%3E%3Cpath%20d%3D%22M3%209h18%22%2F%3E%3C%2Fg%3E" style={{
        flex: '0 0 auto',
        position: 'relative',
        width: '36px',
        order: '3'
      }}></ItemAside>      
        
    <ItemAside data-id="ItemAside-mxj49b8y-a" layout={true} data-name="item-aside" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M12%2020v2m0-20v2m4%205v6m1%205v2m0-20v2M2%2012h2m-2%205h2M2%207h2m16%205h2m-2%205h2M20%207h2M7%2020v2M7%202v2m1%209h4m-4%202v-4a2%202%200%200%201%204%200v4%22%2F%3E%3Crect%20width%3D%2216%22%20height%3D%2216%22%20x%3D%224%22%20y%3D%224%22%20rx%3D%222%22%2F%3E%3C%2Fg%3E" style={{
        flex: '0 0 auto',
        position: 'relative',
        width: '36px',
        order: '4'
      }}></ItemAside>      
    
    <ItemAside data-id="ItemAside-mxm4ph42-4" layout={true} data-name="item-aside" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M12%2020v2m0-20v2m4%205v6m1%205v2m0-20v2M2%2012h2m-2%205h2M2%207h2m16%205h2m-2%205h2M20%207h2M7%2020v2M7%202v2m1%209h4m-4%202v-4a2%202%200%200%201%204%200v4%22%2F%3E%3Crect%20width%3D%2216%22%20height%3D%2216%22%20x%3D%224%22%20y%3D%224%22%20rx%3D%222%22%2F%3E%3C%2Fg%3E" style={{
        flex: '0 0 auto',
        position: 'relative',
        width: '36px',
        order: '5'
      }}></ItemAside><OktWhite data-id="OktWhite-mxjb6ktl-2d" layout={true} data-name="OktWhite" name="icon-1" style={{
        position: 'relative',
        flex: '0 0 auto',
        width: '24px',
        height: '23.2px',
        order: '0'
      }}></OktWhite>
    <ThemeToggle data-id="ThemeToggle-mxjbkqpi-2o" layout={true} data-name="Theme Toggle" style={{
        width: '44px',
        height: '44px',
        flex: '0 0 auto',
        position: 'relative',
        order: '6'
      }}></ThemeToggle></motion.div>
    </LayoutGroup>;
}
export default withResponsiveProps(Asider);
