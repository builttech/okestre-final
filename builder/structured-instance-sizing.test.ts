import {describe, it, expect} from 'vitest';
import {structuredWidthMode, structuredInstanceContainerStyles} from './structured-instance-sizing';

describe('structured instance intrinsic width',()=>{
  it.each(['', 'auto', 'min-content'])('hugs %s without pinning a pixel measurement',width=>{
    const el=document.createElement('div');
    expect(structuredInstanceContainerStyles(el,{width}).width).toBe('max-content');
    expect(el.getAttribute('data-structured-width')).toBe(width?'fit':'inherit');
  });
  it.each([{width:'300px'},{width:'100%'},{width:'40vw'},{width:'fit-content'},{width:'max-content'},{width:'auto',flex:'1 0 0px'},{width:'auto',alignSelf:'stretch'},{position:'absolute',left:'0px',right:'0px',width:'auto'}])('preserves explicit dimension or Fill: %o',styles=>{
    const el=document.createElement('div');
    expect(structuredWidthMode(styles)).toBe('explicit');
    expect(structuredInstanceContainerStyles(el,styles)).toEqual(styles);
    expect(el.hasAttribute('data-structured-width')).toBe(false);
  });
  it('clears a synthetic width when switching to flex Fill',()=>{
    const el=document.createElement('div');
    structuredInstanceContainerStyles(el,{});
    expect(structuredInstanceContainerStyles(el,{flex:'1 0 0px'})).toEqual({flex:'1 0 0px',width:''});
    expect(el.hasAttribute('data-structured-width')).toBe(false);
  });
});
