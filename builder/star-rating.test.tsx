// @vitest-environment jsdom
import React from 'react';
import {describe,it,expect,afterEach,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {compileCodeComponent} from '@/canvas/code-component-runtime';
import {parseComponentControlsMeta} from '@/code/components/controls-parser';
import {DEFAULT_DESIGN_PRESETS_CSS} from './default-presets';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,syncBuiltInCodeComponents} from './project-fs';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {STAR_RATING_COMPONENT,PREVIOUS_STAR_RATING_COMPONENT,PREVIOUS_REFINED_STAR_RATING_COMPONENT} from './default-code-components/StarRating';
const Rating=compileCodeComponent(STAR_RATING_COMPONENT,'StarRating',{previewMode:true,skipCache:true})!;
afterEach(cleanup);
describe('Star Rating refinement',()=>{
 it('installs, uses real tokens and preserves customized files',()=>{
  const fs=new InMemoryProjectFS(createEmptyProject());
  expect(getToolbarItemConfig('cs-starRating')?.elementType).toBe('StarRating');
  expect(installBuiltInCodeComponent(fs,'StarRating')).toBe(true);
  const file='components/StarRating.tsx';
  expect(fs.readFile(file)).toBe(STAR_RATING_COMPONENT);
  fs.writeFile(file,PREVIOUS_STAR_RATING_COMPONENT);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(STAR_RATING_COMPONENT);
  fs.writeFile(file,PREVIOUS_REFINED_STAR_RATING_COMPONENT);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(STAR_RATING_COMPONENT);
  fs.writeFile(file,PREVIOUS_STAR_RATING_COMPONENT+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(PREVIOUS_STAR_RATING_COMPONENT+'\n// custom');
  expect(parseComponentControlsMeta(STAR_RATING_COMPONENT)!.controls.starStyle.controls!.starSize.type).toBe('select');
  for(const [,token] of STAR_RATING_COMPONENT.matchAll(/var\(--([a-z0-9-]+)\)/g))expect(DEFAULT_DESIGN_PRESETS_CSS,token).toContain('--'+token+':');
  expect(STAR_RATING_COMPONENT).not.toMatch(/#[a-fA-F0-9]{3,8}\b/);
 });
 it('renders exact half-star fill, label, note and count with semantic colors',()=>{
  const {container}=render(<Rating defaultValue={3.5} allowHalf showValue showReviewCount reviewCount={124} variant="success" helperText="Sua avaliação"/>);
  const slider=screen.getByRole('slider',{name:'Avaliação'});
  expect(slider.getAttribute('aria-valuenow')).toBe('3.5');
  expect(Array.from(container.querySelectorAll('[data-rating-star]')).map(x=>x.getAttribute('data-fill'))).toEqual(['1','1','1','0.5','0']);
  expect(container.querySelector('[data-rating-star="4"] svg:last-child')?.getAttribute('stroke')).toBe('var(--color-success)');
  expect(container.querySelector('[data-rating-value]')?.textContent).toBe('3,5/5');
  expect(container.querySelector('[data-rating-count]')?.textContent).toBe('(124)');
  expect(screen.getByText('Sua avaliação')).toBeTruthy();
 });
 it('supports keyboard, clear, native form data and reset',()=>{
  const changed=vi.fn();
  const {container}=render(<form><Rating defaultValue={2} allowHalf name="score" onValueChange={changed}/></form>);
  const slider=screen.getByRole('slider'),form=container.querySelector('form')!;
  fireEvent.keyDown(slider,{key:'ArrowRight'});expect(changed).toHaveBeenLastCalledWith(2.5);
  expect(new FormData(form).get('score')).toBe('2.5');
  fireEvent.keyDown(slider,{key:'End'});expect(slider.getAttribute('aria-valuenow')).toBe('5');
  fireEvent.keyDown(slider,{key:'Delete'});expect(slider.getAttribute('aria-valuenow')).toBe('0');
  fireEvent.reset(form);expect(slider.getAttribute('aria-valuenow')).toBe('2');
 });
 it('blocks required empty submission and keeps read-only / disabled immutable',()=>{
  const changed=vi.fn();
  const {container,rerender}=render(<form><Rating required onValueChange={changed}/></form>);
  const form=container.querySelector('form')!;
  expect(fireEvent.submit(form)).toBe(false);
  expect(screen.getByRole('alert').textContent).toBe('Selecione uma avaliação.');
  fireEvent.keyDown(screen.getByRole('slider'),{key:'Home'});
  expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('1');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(fireEvent.submit(form)).toBe(true);
  rerender(<form><Rating value={4} readOnly onValueChange={changed}/></form>);
  fireEvent.keyDown(screen.getByRole('slider'),{key:'End'});expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('4');
  rerender(<form><Rating value={4} disabled onValueChange={changed}/></form>);
  expect(new FormData(form).has('rating')).toBe(false);
  expect(changed).toHaveBeenCalledTimes(1);
 });
 it('keeps controlled values authoritative and does not clear required rating',()=>{
  const changed=vi.fn();const {rerender}=render(<Rating value={3} required allowHalf onValueChange={changed}/>);
  const slider=screen.getByRole('slider');fireEvent.keyDown(slider,{key:'ArrowRight'});expect(changed).toHaveBeenCalledWith(3.5);expect(slider.getAttribute('aria-valuenow')).toBe('3');
  rerender(<Rating value={3.5} required allowHalf onValueChange={changed}/>);expect(slider.getAttribute('aria-valuenow')).toBe('3.5');
  fireEvent.keyDown(slider,{key:'Delete'});expect(changed).toHaveBeenCalledTimes(1);
 });
 it('never draws a focus border on pointer activation even if browser reports focus-visible',()=>{
  const {container}=render(<Rating/>);
  const slider=screen.getByRole('slider'),star=container.querySelector('[data-rating-star="5"]')!;
  const spy=vi.spyOn(slider,'matches').mockReturnValue(true);
  fireEvent.pointerDown(star);fireEvent.focus(slider);fireEvent.click(star);
  expect(slider.getAttribute('aria-valuenow')).toBe('5');
  expect(slider.style.outline).toBe('none');
  expect(slider.style.boxShadow).toBe('none');
  expect(['','none']).toContain(slider.style.borderStyle);
  fireEvent.keyDown(slider,{key:'ArrowLeft'});
  expect(slider.style.outline).toContain('var(--border-hairline-width)');
  fireEvent.pointerDown(star);fireEvent.click(star);
  expect(slider.style.outline).toBe('none');spy.mockRestore();
 });
 it('uses a thin keyboard-only focus ring',()=>{
  render(<Rating/>);const slider=screen.getByRole('slider');
  const spy=vi.spyOn(slider,'matches').mockReturnValue(false);
  fireEvent.focus(slider);expect(slider.style.outline).toBe('none');
  fireEvent.blur(slider);spy.mockReturnValue(true);fireEvent.focus(slider);
  expect(slider.style.outline).toContain('var(--border-hairline-width)');
  fireEvent.blur(slider);expect(slider.style.outline).toBe('none');spy.mockRestore();
 });
});
