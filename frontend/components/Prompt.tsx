'use client';

import React from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
import PromptEditor from '@/components/PromptEditor';
import MenuDeInsercaoDoPrompt from "@/components/MenuDeInsercaoDoPrompt";
const cn_prompt_insert_menu = <MenuDeInsercaoDoPrompt data-id="prompt-insert-menu" data-name="Menu de inserção" data-canvas-node="true" style={{
  position: 'absolute',
  left: '0px',
  top: '272px'
}} />;
const variantConfig = [{
  name: 'default',
  label: 'Padrão',
  x: 0,
  y: 0,
  isPrimary: true
}, {
  name: 'focused',
  label: 'Em foco',
  x: 600,
  y: 0
}, {
  name: 'insert',
  label: 'Menu de inserção',
  x: 1200,
  y: 0
}];
function Prompt({
  style,
  initialVariant = 'default',
  label = 'PROMPT',
  placeholder = 'Escreva as instruções aqui, / inserir',
  defaultValue = '',
  value,
  onValueChange,
  onRequestInsert,
  ...rest
}: {
  [key: string]: any;
  style?: React.CSSProperties;
  initialVariant?: string;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  onRequestInsert?: (category: 'skills' | 'files' | 'tools' | 'knowledge') => string | undefined | Promise<string | undefined>;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  return <LayoutGroup>
      <motion.div layoutScroll={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky'} layout={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky' ? "size" : true} data-id="prompt-root" {...rest} data-mroot="prompt-root" data-name="Prompt" style={{
      position: 'relative',
      display: 'flex',
      flexDirection: 'column',
      width: '526px',
      maxWidth: '526px',
      height: '168px',
      boxSizing: 'border-box',
      overflow: 'visible',
      ...style
    }} initial={['default', initialVariant]} animate={['default', initialVariant]}>
        <PromptEditor data-id="prompt-editor" data-name="Editor de instruções" appearance={initialVariant} label={label} placeholder={placeholder} defaultValue={defaultValue} value={value} onValueChange={onValueChange} onRequestInsert={onRequestInsert} style={{
        position: 'relative',
        width: '100%',
        height: '168px',
        order: '0',
        flex: '0 0 auto'
      }}>{cn_prompt_insert_menu}</PromptEditor>
      </motion.div>
    </LayoutGroup>;
}
export default withResponsiveProps(Prompt);
