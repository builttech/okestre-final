import {describe,it,expect} from 'vitest';
import {overlayMenuLayout,fixedOverlayAvailable} from './overlay-menu-layout';
describe('overlay chooser',()=>{
 it('shows all native choices within the viewport when anchored near bottom',()=>{
  const result=overlayMenuLayout({left:270,right:300,top:475,bottom:495},{width:320,height:512},360);
  expect(result.top).toBeGreaterThanOrEqual(8);
  expect(result.top+result.maxHeight).toBeLessThanOrEqual(504);
  expect(result.left+result.width).toBeLessThanOrEqual(312);
  expect(result.maxHeight).toBe(360);
 });
 it('allows scrolling rather than clipping options on short displays',()=>{
  const result=overlayMenuLayout({left:220,right:250,top:100,bottom:120},{width:260,height:240},520);
  expect(result).toEqual({left:8,top:8,width:244,maxHeight:224});
 });
 it('opens below the trigger when space permits',()=>{
  expect(overlayMenuLayout({left:600,right:620,top:80,bottom:100},{width:800,height:700},340).top).toBe(104);
 });
 it('supports pages, components and templates but not detached canvas nodes',()=>{
  expect(fixedOverlayAvailable(false,false,false)).toBe(true);
  expect(fixedOverlayAvailable(false,true,true)).toBe(true);
  expect(fixedOverlayAvailable(false,true,false)).toBe(true);
  expect(fixedOverlayAvailable(true,false,false)).toBe(false);
 });
});
