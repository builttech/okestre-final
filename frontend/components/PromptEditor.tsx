'use client';

/** @label "Editor de Prompt" */
/** @comment "Campo de instruções com contador e colagem. O menu é um componente nativo ligado pelo slot Menu de inserção. Para inserir recursos reais, conecte onRequestInsert à aplicação." */
/** @defaultWidth 526 */
/** @defaultHeight 168 */
import React, { useState, useEffect, useRef } from 'react';
import { withResponsiveProps, useStaticCanvas } from '@revyme/runtime';
import MenuDeInsercaoDoPrompt from "@/components/MenuDeInsercaoDoPrompt";
type Category = 'skills' | 'files' | 'tools' | 'knowledge';
type PromptProps = React.HTMLAttributes<HTMLDivElement> & {
  label?: string;
  placeholder?: string;
  appearance?: string;
  style?: React.CSSProperties;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  onRequestInsert?: (category: Category) => string | undefined | Promise<string | undefined>;
};
function PromptEditor({
  style,
  appearance = 'default',
  label = 'PROMPT',
  placeholder = 'Escreva as instruções aqui, / inserir',
  value,
  defaultValue = '',
  onValueChange,
  onRequestInsert,
  children,
  ...props
}: PromptProps) {
  const onCanvas = useStaticCanvas();
  const id = React.useId();
  const field = React.useRef<HTMLTextAreaElement>(null);
  const menuId = id + '-insert';
  const attachedMenu = React.Children.toArray(children)[0];
  const root = React.useRef<HTMLDivElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  const pendingInsert = React.useRef(false);
  const textRevision = React.useRef(0);
  const menuPosition: React.CSSProperties = {
    position: 'absolute',
    bottom: '36px',
    left: '12px',
    right: '12px',
    zIndex: 2
  };
  const replaceAt = React.useRef<{
    start: number;
    end: number;
    value: string;
  } | null>(null);
  const [draft, setDraft] = React.useState(defaultValue);
  const [focused, setFocused] = React.useState(appearance !== 'default');
  const [open, setOpen] = React.useState(appearance === 'insert');
  const [notice, setNotice] = React.useState('');
  const displayText = onCanvas && appearance === 'insert' && !(value ?? draft) ? '/' : value ?? draft;
  React.useEffect(() => {
    setFocused(appearance !== 'default');
    setOpen(appearance === 'insert');
  }, [appearance]);
  React.useEffect(() => {
    const element = root.current;
    if (!open || onCanvas || !element) return;
    const dismiss = (event: PointerEvent) => {
      if (event.composedPath().includes(element)) return;
      replaceAt.current = null;
      setOpen(false);
    };
    element.ownerDocument.addEventListener('pointerdown', dismiss, true);
    return () => element.ownerDocument.removeEventListener('pointerdown', dismiss, true);
  }, [open, onCanvas]);
  function update(next: string) {
    textRevision.current += 1;
    setDraft(next);
    onValueChange?.(next);
    setNotice('');
  }
  function insertText(content: string, range?: {
    start: number;
    end: number;
  }) {
    const node = field.current;
    if (!node) return;
    const {
      value: current,
      selectionStart,
      selectionEnd
    } = node;
    const start = range?.start ?? selectionStart;
    const end = range?.end ?? selectionEnd;
    update(current.slice(0, start) + content + current.slice(end));
    if (root.current?.contains(node.ownerDocument.activeElement)) {
      node.focus();
      requestAnimationFrame(() => {
        if (node.ownerDocument.activeElement === node) {
          node.setSelectionRange(start + content.length, start + content.length);
        }
      });
    }
  }
  function handleTyping(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const {
      value: next,
      selectionStart: caret
    } = event.currentTarget;
    update(next);
    const slash = !(event.nativeEvent as InputEvent).isComposing && /(^|\s)\/$/.test(next.slice(0, caret));
    replaceAt.current = slash ? {
      start: caret - 1,
      end: caret,
      value: next
    } : null;
    setOpen(slash);
  }
  function toggleMenu() {
    replaceAt.current = null;
    if (open) {
      setOpen(false);
      field.current?.focus();
      return;
    }
    setNotice('');
    setOpen(true);
    setFocused(true);
    requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>('button[data-prompt-option]')?.focus());
  }
  function handleCategoryClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!open) return;
    const option = (event.target as Element).closest?.('button[data-prompt-option]');
    if (!option || !menu.current?.contains(option)) return;
    const category = option.getAttribute('data-prompt-option');
    if (category === 'skills' || category === 'files' || category === 'tools' || category === 'knowledge') {
      void chooseCategory(category);
    }
  }
  async function chooseCategory(category: Category) {
    const node = field.current;
    if (!node || pendingInsert.current) return;
    const revision = textRevision.current;
    const range = replaceAt.current ?? {
      start: node.selectionStart,
      end: node.selectionEnd,
      value: node.value
    };
    replaceAt.current = null;
    setOpen(false);
    node?.focus();
    if (!onRequestInsert) {
      setNotice('Catálogo de recursos não conectado.');
      return;
    }
    pendingInsert.current = true;
    setNotice('Carregando recursos…');
    try {
      const result = await onRequestInsert(category);
      if (field.current !== node) return;
      if (!result) {
        setNotice('');
      } else if (range.value === node.value && revision === textRevision.current) {
        insertText(result, range);
      } else {
        setNotice('O texto mudou. Selecione o recurso novamente.');
      }
    } catch {
      if (field.current === node) setNotice('Não foi possível carregar os recursos.');
    } finally {
      pendingInsert.current = false;
    }
  }
  async function pastePrompt() {
    try {
      const content = await navigator.clipboard.readText();
      if (content) insertText(content);
    } catch {
      field.current?.focus();
      setNotice('Use o atalho de colar do seu teclado.');
    }
  }
  function handleBlur(event: React.FocusEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    replaceAt.current = null;
    setFocused(false);
    setOpen(false);
  }
  function handleKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!open || event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      replaceAt.current = null;
      setOpen(false);
      field.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const options = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button[data-prompt-option]') ?? []);
      if (!options.length) return;
      event.preventDefault();
      const index = options.indexOf(event.currentTarget.ownerDocument.activeElement as HTMLButtonElement);
      const next = event.key === 'ArrowDown' ? (index + 1) % options.length : index <= 0 ? options.length - 1 : index - 1;
      options[next].focus();
    }
  }
  return <div {...props} ref={root} data-prompt-part="prompt-root" data-prompt-focused={focused || open} onFocus={() => setFocused(true)} onBlur={handleBlur} onKeyDown={handleKeys} style={{
    position: 'relative',
    width: '100%',
    maxWidth: '100%',
    height: 'auto',
    boxSizing: 'border-box',
    color: 'var(--color-text)',
    fontFamily: 'var(--typo-input-font)',
    fontSize: 'var(--typo-input-size)',
    lineHeight: 'var(--typo-input-line-height)',
    overflow: 'visible',
    ...style
  }}>
        
        <div data-prompt-part="prompt-header" className="rv-style-1rughbt">
          <label data-prompt-part="prompt-label" htmlFor={id} className="rv-style-1ou35dg">{label}</label>
          <span data-prompt-part="prompt-help" tabIndex={0} aria-label="Escreva instruções para orientar o agente." title="Escreva instruções para orientar o agente." className="rv-style-m0wvl9">
            <svg data-prompt-part="prompt-help-icon" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rv-style-1lkcrqy"><circle cx="12" cy="12" r="9" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4m.1 3h.01" /></svg>
          </span>
          <button data-prompt-part="prompt-paste" type="button" title="Colar instruções" aria-label="Colar instruções" onClick={pastePrompt} className="rv-style-bp61ee">
            <svg data-prompt-part="prompt-paste-icon" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rv-style-130ye8y"><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" /></svg>
          </button>
        </div>
        <div data-prompt-part="prompt-field" className="rv-style-1gkassx">
          <textarea data-prompt-part="prompt-textarea" id={id} value={displayText} onChange={handleTyping} ref={field} placeholder={placeholder} aria-describedby={id + '-status'} className="rv-style-1h87k4" />
          <div data-prompt-part="prompt-footer" className="rv-style-zqt7gz">
            <button data-prompt-part="prompt-insert" type="button" onClick={toggleMenu} aria-expanded={open} aria-controls={open ? menuId : undefined} className="rv-style-1bj0hjr">
              <svg data-prompt-part="prompt-insert-icon" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rv-style-1lkcrqy"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="m9 16 6-8" /></svg>
              <span data-prompt-part="prompt-insert-label" className="rv-style-1crbtu0">Inserir</span>
            </button>
            <span data-prompt-part="prompt-status" id={id + '-status'} role="status" className="rv-style-p7nz2y">{notice}</span>
            <output data-prompt-part="prompt-count" htmlFor={id} aria-label={Array.from(displayText).length + ' caracteres'} className="rv-style-17aa9ml">{Array.from(displayText).length}</output>
          </div>
          {open && <div data-prompt-part="prompt-overlay" id={menuId} ref={menu} style={menuPosition} onClick={handleCategoryClick} onMouseDown={event => {
        if ((event.target as Element).closest?.('button[data-prompt-option]')) event.preventDefault();
      }}>
              {React.isValidElement<{
          style?: React.CSSProperties;
        }>(attachedMenu) ? React.cloneElement(attachedMenu, {
          style: {
            ...attachedMenu.props.style,
            position: 'relative',
            top: undefined,
            left: undefined,
            right: undefined,
            bottom: undefined
          }
        }) : <MenuDeInsercaoDoPrompt />}
            </div>}
        </div>
      </div>;
}
export default withResponsiveProps(PromptEditor);
