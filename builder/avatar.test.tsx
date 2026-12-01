// @vitest-environment jsdom
import React,{useState} from 'react';
import { describe,it,expect,afterEach,vi } from 'vitest';
import { render,screen,fireEvent,cleanup,waitFor } from '@testing-library/react';
import { compileCodeComponent } from '@/canvas/code-component-runtime';
import { parseComponentControlsMeta } from '@/code/components/controls-parser';
import { DEFAULT_DESIGN_PRESETS_CSS } from './default-presets';
import { InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents,installBuiltInCodeComponent } from './project-fs';
import { AVATAR_COMPONENT,PREVIOUS_AVATAR_COMPONENT } from './default-code-components/Avatar';
import { getToolbarItemConfig } from '@/canvas/drag/toolbar-item-config';
import UploadControl from '@/editor/controls/UploadControl';
import { LocalBackend } from '@/backend/local-backend';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const Avatar=compileCodeComponent(AVATAR_COMPONENT,'Avatar',{previewMode:true,skipCache:true})!;
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ZkAAAAASUVORK5CYII=';
const photo='data:image/png;base64,'+png;
describe('Avatar native review',()=>{
 it('installs through the catalog, with upload control and real library tokens',()=>{
  expect(getToolbarItemConfig('cs-avatar')?.elementType).toBe('Avatar');
  const fs=new InMemoryProjectFS(createEmptyProject());
  installBuiltInCodeComponent(fs,'Avatar');
  expect(fs.readFile('components/Avatar.tsx')).toBe(AVATAR_COMPONENT);
  const meta=parseComponentControlsMeta(AVATAR_COMPONENT)!;
  expect(meta.controls.src).toMatchObject({type:'upload',accept:'image/*',multiple:false,default:''});
  expect(meta.controls.imageUrl.type).toBe('text');
  for(const [,token] of AVATAR_COMPONENT.matchAll(/var\(--([a-z0-9-]+)(?:\)|,)/g))
   expect(DEFAULT_DESIGN_PRESETS_CSS,token).toContain('--'+token+':');
  expect(AVATAR_COMPONENT).not.toMatch(/#[a-fA-F0-9]{3,8}\b/);
 });
 it('preserves existing native avatar instances and custom code on migration',()=>{
  const fs=new InMemoryProjectFS(createEmptyProject()),file='components/Avatar.tsx';
  fs.writeFile(file,PREVIOUS_AVATAR_COMPONENT);syncBuiltInCodeComponents(fs);
  expect(fs.readFile(file)).toBe(AVATAR_COMPONENT);
  fs.writeFile(file,PREVIOUS_AVATAR_COMPONENT+'\n// custom');syncBuiltInCodeComponents(fs);
  expect(fs.readFile(file)).toBe(PREVIOUS_AVATAR_COMPONENT+'\n// custom');
 });
 it('supports auto sizing, shape, semantic appearance and presence',()=>{
  const {container,rerender}=render(<Avatar name="Ana Silva" status="online" shape="circle" variant="success" appearance="solid" style={{width:'fit-content',height:'fit-content'}}/>);
  expect(screen.getByRole('img',{name:'Ana Silva — Online'})).toBeTruthy();
  expect(container.querySelector<HTMLElement>('[data-avatar-frame]')!.style.width).toBe('var(--space-16)');
  const face=container.querySelector<HTMLElement>('[data-avatar-face]')!;
  expect(face.style.backgroundColor).toBe('var(--color-success)');
  expect(face.style.color).toBe('var(--color-on-status)');
  expect(face.style.borderRadius).toBe('var(--radius-full)');
  expect(container.querySelector<HTMLElement>('[data-avatar-status]')!.style.backgroundColor).toBe('var(--color-success)');
  rerender(<Avatar shape="rounded" radiusPreset="var(--radius-md)" style={{width:'80px',height:'80px'}}/>);
  expect(face.style.borderRadius).toBe('var(--radius-md)');
  expect(container.querySelector<HTMLElement>('[data-avatar-frame]')!.style.width).toBe('100%');
 });
 it('handles loading, error, retry and replacement without stale image state',()=>{
  const load=vi.fn(),error=vi.fn();
  const {container,rerender}=render(<Avatar src={photo} onImageLoad={load} onImageError={error}/>);
  const img=()=>container.querySelector<HTMLImageElement>('[data-avatar-photo]');
  expect(container.textContent).toContain('AS');
  fireEvent.load(img()!);expect(load).toHaveBeenCalledOnce();expect(container.textContent).not.toContain('AS');
  fireEvent.error(img()!);expect(error).toHaveBeenCalledOnce();expect(img()).toBeNull();
  rerender(<Avatar src="" fallback="icon"/>);expect(container.querySelector('svg')).toBeTruthy();
  rerender(<Avatar src={photo}/>);expect(img()?.getAttribute('src')).toBe(photo);
  rerender(<Avatar src="javascript:alert(1)" fallback="icon"/>);expect(img()).toBeNull();
  rerender(<Avatar imageUrl="https://example.com/avatar.png"/>);expect(img()?.getAttribute('src')).toBe('https://example.com/avatar.png');
  rerender(<Avatar src={photo} showImage={false}/>);expect(img()).toBeNull();
 });
 it('uses the actual native media picker and local file backend to upload, persist, replace and clear',async()=>{
  function Harness(){
   const [src,setSrc]=useState('');
   return <><UploadControl value={src} onChange={setSrc} accept="image/*"/><Avatar src={src}/></>;
  }
  const {container}=render(<Harness/>);
  fireEvent.click(screen.getByRole('button',{name:'Choose image'}));
  const upload=await waitFor(()=>{const el=Array.from(document.querySelectorAll<HTMLInputElement>('input[type=file]')).find(i=>i.closest('label'));expect(el).toBeTruthy();return el!;});
  const file=new File([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],'avatar.png',{type:'image/png'});
  fireEvent.change(upload,{target:{files:[file]}});
  await waitFor(()=>expect(container.querySelector('[data-avatar-photo]')?.getAttribute('src')).toBe(photo));
  const backend=new LocalBackend();
  expect(await backend.uploadAsset('avatar-test',file)).toBe(photo);
  fireEvent.load(container.querySelector('[data-avatar-photo]')!);
  expect(screen.getByRole('button',{name:'Change'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Remove image'}));
  expect(container.querySelector('[data-avatar-photo]')).toBeNull();
  expect(container.textContent).toContain('AS');
 });
});
