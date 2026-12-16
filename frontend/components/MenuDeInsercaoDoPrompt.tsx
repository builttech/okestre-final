'use client';

import React from 'react';
import NativeIcon from '@/components/NativeIcon';
import { withResponsiveProps } from '@revyme/runtime';
const variantConfig = [{
  name: 'default',
  label: 'Padrão',
  x: 0,
  y: 0,
  isPrimary: true
}];
function MenuDeInsercaoDoPrompt({
  style,
  menuId = ''
}: {
  style?: React.CSSProperties;
  menuId?: string;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  return <div data-id="prompt-menu" data-name="Categorias de recursos" id={menuId || undefined} role="group" aria-label="Categorias de recursos" style={{
    height: 'auto',
    "position": "relative",
    "width": "248px",
    "maxWidth": "90%",
    "boxSizing": "border-box",
    "display": "flex",
    "flexDirection": "column",
    "padding": "4px",
    "backgroundColor": "var(--color-surface)",
    "border": "var(--border-default-width) var(--border-default-style) var(--border-default-color)",
    "borderRadius": "12px",
    "boxShadow": "var(--shadow-popover)",
    ...style
  }}>
                <button data-id="prompt-option-skills" data-name="Habilidades" type="button" data-prompt-option="skills" className="rv-style-zc4enu">
                  <NativeIcon data-id="prompt-skills-icon" data-name="Ícone" iconName="package" iconData="%3Cpath%20d%3D%22M21%208.5v7a2%202%200%200%201-1%201.7l-7%204a2%202%200%200%201-2%200l-7-4a2%202%200%200%201-1-1.7v-7a2%202%200%200%201%201-1.7l7-4a2%202%200%200%201%202%200l7%204a2%202%200%200%201%201%201.7ZM3.5%207.5%2012%2012l8.5-4.5M12%2012v9.5%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "0",
        "flex": "0 0 auto",
        "width": "14px",
        "height": "14px"
      }} />
                  <span data-id="prompt-skills-label" data-name="Rótulo" title="Habilidades" className="rv-style-tyyl63">Habilidades</span>
                  <NativeIcon data-id="prompt-skills-next" data-name="Seta" iconName="chevron-right" iconData="%3Cpath%20d%3D%22m9%2018%206-6-6-6%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "2",
        "flex": "0 0 auto",
        "width": "10px",
        "height": "10px"
      }} />
                </button>
                <button data-id="prompt-option-files" data-name="Arquivos" type="button" data-prompt-option="files" className="rv-style-daoxrn">
                  <NativeIcon data-id="prompt-files-icon" data-name="Ícone" iconName="file" iconData="%3Cpath%20d%3D%22M14%202H8L4%206v14a2%202%200%200%200%202%202h12a2%202%200%200%200%202-2v-9Z%20M4%207h5V2%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "0",
        "flex": "0 0 auto",
        "width": "14px",
        "height": "14px"
      }} />
                  <span data-id="prompt-files-label" data-name="Rótulo" title="Arquivos" className="rv-style-tyyl63">Arquivos</span>
                  <NativeIcon data-id="prompt-files-next" data-name="Seta" iconName="chevron-right" iconData="%3Cpath%20d%3D%22m9%2018%206-6-6-6%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "2",
        "flex": "0 0 auto",
        "width": "10px",
        "height": "10px"
      }} />
                </button>
                <button data-id="prompt-option-tools" data-name="Ferramentas" type="button" data-prompt-option="tools" className="rv-style-1c4g858">
                  <NativeIcon data-id="prompt-tools-icon" data-name="Ícone" iconName="box" iconData="%3Cpath%20d%3D%22m12%202%209%205v10l-9%205-9-5V7z%20M3%207l9%205%209-5%20M12%2012v10%20M7.5%204.5l9%205%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "0",
        "flex": "0 0 auto",
        "width": "14px",
        "height": "14px"
      }} />
                  <span data-id="prompt-tools-label" data-name="Rótulo" title="Ferramentas" className="rv-style-tyyl63">Ferramentas</span>
                  <NativeIcon data-id="prompt-tools-next" data-name="Seta" iconName="chevron-right" iconData="%3Cpath%20d%3D%22m9%2018%206-6-6-6%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "2",
        "flex": "0 0 auto",
        "width": "10px",
        "height": "10px"
      }} />
                </button>
                <button data-id="prompt-option-knowledge" data-name="Recuperação de conhecimento" type="button" data-prompt-option="knowledge" className="rv-style-47rsat">
                  <NativeIcon data-id="prompt-knowledge-icon" data-name="Ícone" iconName="book-open" iconData="%3Cpath%20d%3D%22M12%206a5%205%200%200%200-4-2H3v15h5a5%205%200%200%201%204%202%205%205%200%200%201%204-2h5V4h-5a5%205%200%200%200-4%202zm0%200v15%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "0",
        "flex": "0 0 auto",
        "width": "14px",
        "height": "14px"
      }} />
                  <span data-id="prompt-knowledge-label" data-name="Rótulo" title="Recuperação de conhecimento" className="rv-style-tyyl63">Recuperação de conhecimento</span>
                  <NativeIcon data-id="prompt-knowledge-next" data-name="Seta" iconName="chevron-right" iconData="%3Cpath%20d%3D%22m9%2018%206-6-6-6%22%2F%3E" color="var(--color-text-muted)" strokeWidth={1.75} style={{
        "position": "relative",
        "order": "2",
        "flex": "0 0 auto",
        "width": "10px",
        "height": "10px"
      }} />
                </button>
            </div>;
}
export default withResponsiveProps(MenuDeInsercaoDoPrompt);
