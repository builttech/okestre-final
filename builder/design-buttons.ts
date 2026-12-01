// Editable design masters, not Code Components. Existing code-based buttons keep their original tags.
export const DESIGN_BUTTON_TAGS={button:'DesignButtonSolid','button-outline':'DesignButtonOutline','button-ghost':'DesignButtonGhost','button-soft':'DesignButtonSoft'} as const;
type DesignButtonTag=typeof DESIGN_BUTTON_TAGS[keyof typeof DESIGN_BUTTON_TAGS];
const modes:Record<DesignButtonTag,{name:string;bg:string;hover:string;pressed:string;border:string;color:string}>={
 DesignButtonSolid:{name:'Button Solid',bg:'var(--color-brand)',hover:'var(--color-brand-strong)',pressed:'var(--color-accent-hover)',border:'transparent',color:'var(--color-text-inverse)'},
 DesignButtonOutline:{name:'Button Outline',bg:'transparent',hover:'var(--color-surface-muted)',pressed:'var(--color-surface-soft)',border:'var(--color-brand)',color:'var(--color-brand)'},
 DesignButtonGhost:{name:'Button Ghost',bg:'transparent',hover:'var(--color-surface-muted)',pressed:'var(--color-surface-soft)',border:'transparent',color:'var(--color-text)'},
 DesignButtonSoft:{name:'Button Soft',bg:'var(--color-accent-subtle)',hover:'var(--color-surface-muted)',pressed:'var(--color-surface-soft)',border:'transparent',color:'var(--color-text)'}
};
export function buildDesignButton(tag:DesignButtonTag):string{
 const m=modes[tag],root=tag.toLowerCase()+'-root',label=tag.toLowerCase()+'-label';
 return `'use client';

import React, { useState, useEffect } from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';

/** @name "${m.name}" */
/** @propMeta {"label":{"type":"plainText","label":"Texto"},"loadingLabel":{"type":"plainText","label":"Texto de carregamento"},"htmlType":{"type":"option","label":"Tipo de ação","options":["button","submit","reset"],"optionsLocked":true},"ariaLabel":{"type":"plainText","label":"Nome acessível"}} */
const variantConfig = [
  { name: 'default', label: 'Default', x: 0, y: 0, isPrimary: true },
  { name: 'default-hover', label: 'Hover', x: 240, y: 0, interactionType: 'hover', parentVariant: 'default' },
  { name: 'default-pressed', label: 'Pressed', x: 240, y: 100, interactionType: 'pressed', parentVariant: 'default' },
  { name: 'default-focus', label: 'Focus', x: 240, y: 200, interactionType: 'focus', parentVariant: 'default' },
  { name: 'disabled', label: 'Disabled', x: 480, y: 0 },
  { name: 'loading', label: 'Loading', x: 720, y: 0 },
];
const connections = [
  { from: 'default', to: 'default-hover', trigger: 'mouseEnter', sourceNode: '${root}' },
  { from: 'default-hover', to: 'default', trigger: 'mouseLeave', sourceNode: '${root}' },
  { from: 'default-pressed', to: 'default', trigger: 'mouseLeave', sourceNode: '${root}' },
  { from: 'default', to: 'default-pressed', trigger: 'clickStart', sourceNode: '${root}' },
  { from: 'default-hover', to: 'default-pressed', trigger: 'clickStart', sourceNode: '${root}' },
  { from: 'default-focus', to: 'default-pressed', trigger: 'clickStart', sourceNode: '${root}' },
  { from: 'default-pressed', to: 'default', trigger: 'click', sourceNode: '${root}' },
  { from: 'default', to: 'default-focus', trigger: 'focus', sourceNode: '${root}' },
  { from: 'default-hover', to: 'default-focus', trigger: 'focus', sourceNode: '${root}' },
  { from: 'default-focus', to: 'default', trigger: 'blur', sourceNode: '${root}' },
  { from: 'default-pressed', to: 'default', trigger: 'blur', sourceNode: '${root}' },
];
const rootVariants = {
  default: { backgroundColor: '${m.bg}', opacity: 1, scale: 1, boxShadow: 'var(--shadow-none)' },
  'default-hover': { backgroundColor: '${m.hover}' },
  'default-pressed': { backgroundColor: '${m.pressed}', scale: 0.98 },
  'default-focus': { boxShadow: 'var(--shadow-focus)' },
  disabled: { opacity: 0.48 },
  loading: { opacity: 0.78 },
};
const labelVariants = {
  default: { display: 'block', transition: { duration: 0 } },
  loading: { display: 'none', transition: { duration: 0 } },
};
const loadingVariants = {
  default: { display: 'none', transition: { duration: 0 } },
  loading: { display: 'block', transition: { duration: 0 } },
};
function ${tag}({ style, label = 'Continuar', loadingLabel = 'Processando...', ariaLabel = '', htmlType = 'button', initialVariant = 'default', ...rest }: { style?: React.CSSProperties; label?: string; loadingLabel?: string; ariaLabel?: string; htmlType?: 'button' | 'submit' | 'reset'; initialVariant?: string; [key: string]: any }) {
  const [variant, setVariant] = useState(initialVariant);
  useEffect(() => { setVariant(initialVariant); }, [initialVariant]);
  return (
    <LayoutGroup>
      <motion.button layout={true} data-id="${root}" data-name="${m.name}" {...rest}
        type={htmlType} aria-label={ariaLabel || undefined} disabled={variant === 'disabled' || variant === 'loading'} aria-busy={variant === 'loading' || undefined}
        variants={rootVariants} initial={['default', initialVariant]} animate={['default', variant]}
        onHoverStart={() => setVariant(variant === 'default' ? 'default-hover' : variant)}
        onHoverEnd={() => setVariant(variant === 'default-hover' || variant === 'default-pressed' ? 'default' : variant)}
        onTapStart={() => setVariant(variant === 'default' || variant === 'default-hover' || variant === 'default-focus' ? 'default-pressed' : variant)}
        onTap={() => setVariant(variant === 'default-pressed' ? 'default' : variant)}
        onTapCancel={() => setVariant(variant === 'default-pressed' ? 'default' : variant)}
        onFocus={() => setVariant(variant === 'default' || variant === 'default-hover' ? 'default-focus' : variant)}
        onBlur={() => setVariant(variant === 'default-focus' || variant === 'default-pressed' ? 'default' : variant)}
        transition={{ duration: 0.15 }}
        style={{
          position: 'relative', boxSizing: 'border-box', width: '160px', height: '48px',
          display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
          gap: 'var(--space-2)', paddingTop: 'var(--space-2)', paddingBottom: 'var(--space-2)',
          paddingLeft: 'var(--space-4)', paddingRight: 'var(--space-4)',
          borderRadius: 'var(--radius-button)', borderWidth: 'var(--border-control-width)', borderStyle: 'solid',
          borderColor: '${m.border}', backgroundColor: '${m.bg}', cursor: 'pointer', ...style
        }}>
        <motion.span layout={true} data-id="${label}" data-name="Label"
          variants={labelVariants} initial={['default', initialVariant]} animate={['default', variant]}
          style={{ position: 'relative', display: 'block', fontFamily: 'var(--typo-button-font)', fontSize: 'var(--typo-button-size)', fontWeight: 'var(--typo-button-weight)', lineHeight: 'var(--typo-button-line-height)', letterSpacing: 'var(--typo-button-spacing)', color: '${m.color}', whiteSpace: 'nowrap' }}>{label}</motion.span>
        <motion.span layout={true} data-id="${root}-loading" data-name="Loading Label"
          variants={loadingVariants} initial={['default', initialVariant]} animate={['default', variant]}
          style={{ position: 'relative', display: 'none', fontFamily: 'var(--typo-button-font)', fontSize: 'var(--typo-button-size)', fontWeight: 'var(--typo-button-weight)', lineHeight: 'var(--typo-button-line-height)', letterSpacing: 'var(--typo-button-spacing)', color: '${m.color}', whiteSpace: 'nowrap' }}>{loadingLabel}</motion.span>
      </motion.button>
    </LayoutGroup>
  );
}
export default withResponsiveProps(${tag});
`;
}
export const DESIGN_BUTTON_MASTERS=Object.values(DESIGN_BUTTON_TAGS).map(tag=>['components/'+tag+'.tsx',buildDesignButton(tag)] as [string,string]);
