// @vitest-environment jsdom
import React from 'react';
import {describe,it,expect,afterEach,vi} from 'vitest';
import {render,screen,act,cleanup} from '@testing-library/react';
import {compileCodeComponent} from '@/canvas/code-component-runtime';
import {parseComponentControlsMeta} from '@/code/components/controls-parser';
import {DEFAULT_DESIGN_PRESETS_CSS} from './default-presets';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent} from './project-fs';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {SPINNER_TEXT_COMPONENT} from './default-code-components/SpinnerText';
const Spinner=compileCodeComponent(SPINNER_TEXT_COMPONENT,'SpinnerText',{previewMode:true,skipCache:true})!;
const messages=[{text:'Primeira'},{text:'Segunda'},{text:'Terceira'}];
afterEach(()=>{cleanup();vi.useRealTimers();});
const tick=(ms:number)=>act(()=>{vi.advanceTimersByTime(ms);});
describe('Spinner Text native',()=>{
 it('registers native insertion, editable messages and Library presets',()=>{
  const fs=new InMemoryProjectFS(createEmptyProject());
  expect(getToolbarItemConfig('cs-spinnerText')?.elementType).toBe('SpinnerText');
  expect(installBuiltInCodeComponent(fs,'SpinnerText')).toBe(true);
  expect(fs.readFile('components/SpinnerText.tsx')).toBe(SPINNER_TEXT_COMPONENT);
  const meta=parseComponentControlsMeta(SPINNER_TEXT_COMPONENT)!;
  expect(meta.controls.messages.type).toBe('objectList');
  for(const [,token] of SPINNER_TEXT_COMPONENT.matchAll(/var\(--([a-z0-9-]+)\)/g))expect(DEFAULT_DESIGN_PRESETS_CSS,token).toContain('--'+token+':');
  expect(SPINNER_TEXT_COMPONENT).not.toMatch(/#[a-fA-F0-9]{3,8}\b/);
 });
 it('cycles and loops through brief messages, stopping when unmounted',()=>{
  vi.useFakeTimers();
  const {container,unmount}=render(<Spinner messages={messages} intervalMs={1000}/>);
  const current=()=>container.querySelector('[data-spinner-text-message]')?.textContent;
  expect(current()).toBe('Primeira');tick(1000);expect(current()).toBe('Segunda');
  tick(1000);expect(current()).toBe('Terceira');tick(1000);expect(current()).toBe('Primeira');
  expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
  unmount();expect(vi.getTimerCount()).toBe(0);
 });
 it('holds last message without loop and displays completion without spinner',()=>{
  vi.useFakeTimers();
  const {container,rerender}=render(<Spinner messages={messages} loop={false} intervalMs={500}/>);
  tick(2500);expect(container.querySelector('[data-spinner-text-message]')?.textContent).toBe('Terceira');
  rerender(<Spinner messages={messages} active={false} completedText="Pronto"/>);
  expect(container.querySelector('[data-spinner-text-message]')?.textContent).toBe('Pronto');
  expect(container.querySelector('[data-spinner-text-icon]')).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  rerender(<Spinner messages={messages} active intervalMs={500}/>);
  expect(container.querySelector('[data-spinner-text-message]')?.textContent).toBe('Primeira');
 });
 it('supports text only, custom colors, stable layout and reduced motion CSS',()=>{
  const {container}=render(<Spinner messages={messages} showSpinner={false} announce={false} customColors textColor="var(--color-info)" transition="none"/>);
  const root=screen.getByRole('status');
  expect(root.getAttribute('aria-live')).toBe('off');
  expect(root.style.color).toBe('var(--color-info)');
  expect(root.style.width).toBe('fit-content');
  expect(container.querySelector('[data-spinner-text-icon]')).toBeNull();
  expect(container.querySelectorAll('span[aria-hidden="true"]')).toHaveLength(3);
  expect(container.querySelector('style')?.textContent).toContain('prefers-reduced-motion:reduce');
 });
 it('uses fallback with empty messages and resets when the list changes',()=>{
  vi.useFakeTimers();
  const {container,rerender}=render(<Spinner messages={[]} intervalMs={500}/>);
  expect(container.querySelector('[data-spinner-text-message]')?.textContent).toBe('Processando...');
  rerender(<Spinner messages={messages} intervalMs={500}/>);tick(500);
  rerender(<Spinner messages={[{text:'Outra mensagem'},{text:'Fim'}]} intervalMs={500}/>);
  expect(container.querySelector('[data-spinner-text-message]')?.textContent).toBe('Outra mensagem');
 });
});
