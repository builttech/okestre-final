import React from 'react';
/** Page-owned contents, grouped by the stable slot key in the component master. */
export function renderNativeSlot(children: React.ReactNode, slot: string): React.ReactNode {
  return React.Children.toArray(children).filter(child => React.isValidElement(child) && (child.props as Record<string, unknown>)['data-slot-content'] === slot);
}
