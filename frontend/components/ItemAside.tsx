'use client';

import React, { useState, useEffect } from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
import NativeIcon from '@/components/NativeIcon';
const variantConfig = [{
  name: 'default',
  label: 'item-aside-default',
  x: 0,
  y: 0,
  isPrimary: true
}, {
  name: 'default-hover',
  label: 'item-aside-default - Hover',
  x: 0,
  y: 60,
  interactionType: 'hover',
  parentVariant: 'default'
}];
const frameMxj3q4pc7Variants = {
  default: {
    aspectRatio: '1.00000 / 1',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'rgba(0, 0, 0, 0)'
  },
  'default-hover': {
    aspectRatio: '1.00000 / 1',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--color-surface-muted)'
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
}];
function ItemAside({
  style,
  initialVariant = 'default',
  iconData = "%3Cpath%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%20d%3D%22M20%2020a2%202%200%200%200%202-2V8a2%202%200%200%200-2-2h-7.9a2%202%200%200%201-1.69-.9L9.6%203.9A2%202%200%200%200%207.93%203H4a2%202%200%200%200-2%202v13a2%202%200%200%200%202%202Z%22%2F%3E",
  ...rest
}: {
  style?: React.CSSProperties;
  initialVariant?: string;
  [key: string]: any;
  iconData?: string;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  const [variant, setVariant] = useState(initialVariant);
  useEffect(() => {
    setVariant(initialVariant);
  }, [initialVariant]);
  return <LayoutGroup>
    <motion.div layoutScroll={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky'} layout={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky' ? "size" : true} onHoverEnd={() => {
      const _n = variant === 'default-hover' ? 'default' : null;
      if (_n) setVariant(_n);
    }} onHoverStart={() => {
      const _n = variant === 'default' ? 'default-hover' : null;
      if (_n) setVariant(_n);
    }} data-id="frame-mxj3q4pc-7" {...rest} data-mroot="frame-mxj3q4pc-7" variants={frameMxj3q4pc7Variants} initial={['default', initialVariant]} data-name="item-aside-default" style={{
      flex: '0 0 auto',
      overflow: 'visible',
      position: 'absolute',
      height: 'min-content',
      aspectRatio: '1.00000 / 1',
      width: '36px',
      order: '0',
      borderRadius: 'var(--radius-md)',
      ...style
    }} animate={['default', variant]}>
        <NativeIcon strokeWidth={1.75} data-id="NativeIcon-mxj3prkh-6" data-name="a-arrow-down" iconName="a-arrow-down" iconData={iconData} style={{
        position: "absolute",
        height: 'min-content',
        aspectRatio: '1.00000 / 1',
        left: '8px',
        top: '8px',
        width: '20px'
      }}></NativeIcon>
      </motion.div>
    </LayoutGroup>;
}
export default withResponsiveProps(ItemAside);
