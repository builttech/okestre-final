import { describe, expect, it } from 'vitest';
import { PathModel } from './PathModel';
import { ellipsePathD } from '@/shared/svg-geometry';

describe('stroke segment removal', () => {
  it.each([0,1,2,3])('opens ellipse at edge %i without changing other curves', index => {
    const model = new PathModel(ellipsePathD(160,100));
    const edges = model.removableSegments();
    expect(edges).toHaveLength(4);
    expect(model.removeSegment(index)).toBe(true);
    expect(model.closed).toBe(false);
    expect(model.anchors).toHaveLength(4);
    const remaining = [...edges.slice(index+1), ...edges.slice(0,index)];
    expect(model.serialize()).toBe(remaining[0].d + remaining.slice(1).map(e => e.d.slice(e.d.indexOf('C'))).join(''));
    expect(new PathModel(model.serialize()).closed).toBe(false);
  });
  it('opens implicit closing line without modifying polygon edges', () => {
    const model=new PathModel('M0 0L10 0L10 10Z');
    expect(model.removeSegment(2)).toBe(true);
    expect(model.serialize()).toBe(new PathModel('M0 0L10 0L10 10').serialize());
  });
  it('trims open endpoints but never joins or deletes internal edges', () => {
    const model=new PathModel('M0 0L10 0L20 0L30 0');
    expect(model.removeSegment(1)).toBe(false);
    expect(model.removeSegment(0)).toBe(true);
    expect(model.serialize()).toBe(new PathModel('M10 0L20 0L30 0').serialize());
    expect(model.removeSegment(1)).toBe(true);
    expect(model.removeSegment(0)).toBe(false);
  });
  it('does not alter compound paths', () => {
    const model=new PathModel('M0 0L10 0M20 0L30 0');
    expect(model.removableSegments()).toEqual([]);
    expect(model.removeSegment(0)).toBe(false);
  });
});
