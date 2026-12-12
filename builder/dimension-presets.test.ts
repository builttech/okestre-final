import {describe,it,expect} from 'vitest';
import {dimensionValue,dimensionPresetPatch,matchingDimensionPresets} from './dimension-presets';
import {parsePresetTokens} from '@/code/generation/preset-gen';
import {presetRenameTarget} from '@/code/project/preset-rename';
describe('dimension presets',()=>{
 it('keeps width and height categories separate from padding and typography',()=>{
 const tokens=parsePresetTokens(':root {\n --width-card: 240px;\n --height-card: 120px;\n --space-card: 16px;\n }');
 expect(matchingDimensionPresets(tokens,'width').map(t=>t.name)).toEqual(['width-card']);
 expect(matchingDimensionPresets(tokens,'minHeight').map(t=>t.name)).toEqual(['height-card']);
 expect(presetRenameTarget('width-card','Hero')).toBe('width-hero');
 expect(presetRenameTarget('height-card','Hero')).toBe('height-hero');
 });
 it('accepts nonnegative single lengths including zero and rejects invalid CSS',()=>{
 for(const value of ['0px','240px','50%','12.5vw','.5vh'])expect(dimensionValue(value)).not.toBeNull();
 for(const value of ['-1px','10px 20px','NaNpx','Infinitypx','auto','fill','url(x)'])expect(dimensionValue(value)).toBeNull();
 });
 it('exits main-axis fill atomically and preserves the preset reference',()=>{
 const p=dimensionPresetPatch('width','var(--width-card)',{flex:'1 0 0px'},true,false);
 expect(p.width).toBe('var(--width-card)');expect(p.flex).toBe('0 0 auto');
 });
 it('exits stretch only on cross axis, retaining unrelated main-axis flex',()=>{
 expect(dimensionPresetPatch('height','var(--height-card)',{alignSelf:'stretch',flex:'1 0 0px'},false,false)).toEqual({height:'var(--height-card)',alignSelf:''});
 });
 it('preserves locked aspect ratio by releasing the opposite dimension',()=>{
 const p=dimensionPresetPatch('width','var(--width-card)',{height:'100px'},false,true);
 expect(p.width).toBe('var(--width-card)');expect(p.height).toBe('min-content');
 });
});
import {parseBorderState,formatBorderIndividual,formatBorderAfterCSS,parseBorderAfterCSS,formatBorderUniform,parseBorderShorthand} from '@/editor/ui/border-utils';
import {borderStateToOverlayVars} from '@/editor/ui/border-overlay-vars';
describe('individual border preset references',()=>{
 it('preserves a single side in inline and overlay serialization without changing other sides',()=>{
 const state=parseBorderState({border:'2px solid red',borderTopWidth:'var(--border-card-width)',borderTopStyle:'var(--border-card-style)',borderTopColor:'var(--border-card-color)'});
 expect(state.isUniform).toBe(false);
 expect(formatBorderIndividual(state).borderTopWidth).toBe('var(--border-card-width)');
 expect(formatBorderIndividual(state).borderRightWidth).toBe('2px');
 const round= parseBorderAfterCSS(formatBorderAfterCSS(state))!;
 expect(round.top.widthRef).toBe('var(--border-card-width)');
 expect(round.right.width).toBe(2);
 expect(borderStateToOverlayVars(state)['--rvb-bw']).toContain('var(--border-card-width)');
 expect(parseBorderShorthand(formatBorderUniform(state.top).border).widthRef).toBe('var(--border-card-width)');
 });
});
