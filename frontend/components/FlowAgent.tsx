'use client';

import * as __rvVisibilityReact from 'react';
import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
import { useRevymeComponentLogic } from "@/components/__RevymeComponentLogicV2";
import NativeIcon from '@/components/NativeIcon';
import TabItem from '@/components/TabItem';
import Accordion from '@/components/Accordion';
import ModeloOptions from '@/components/ModeloOptions';
import Prompt from '@/components/Prompt';
import Textarea from '@/components/Textarea';
import { motion as __RevymeNativeMotion } from 'framer-motion';
const variantConfig = [{
  name: 'default',
  label: 'FlowAgent',
  x: 0,
  y: 0,
  isPrimary: true
}];
const pMxgyb6e34Variants = {
  default: {
    flex: '0 0 auto',
    color: 'var(--color-on-action)',
    fontFamily: 'var(--typo-button-font)',
    fontWeight: 'var(--typo-button-weight)',
    textTransform: 'var(--typo-button-transform)',
    textDecoration: 'var(--typo-button-decoration)',
    textShadow: 'var(--typo-button-shadow)',
    fontSize: 'var(--typo-button-size)',
    letterSpacing: 'var(--typo-button-spacing)',
    lineHeight: 'var(--typo-button-line-height)'
  }
};
const frameMxj6wxs1JVariants = {
  default: {
    flex: '0 0 auto',
    backgroundColor: 'var(--color-action)',
    borderRadius: 'var(--radius-xs)',
    paddingRight: '12px',
    paddingLeft: '12px',
    paddingTop: 'var(--space-sm)',
    paddingBottom: 'var(--space-sm)'
  }
};
const frameMxj77q56RVariants = {
  default: {
    flex: '1 0 0px',
    display: 'flex',
    filter: 'none'
  }
};
const frameMxj7al1aSVariants = {
  default: {
    borderRadius: 'var(--radius-xs)',
    WebkitBackdropFilter: 'blur(21.5px)',
    backgroundColor: 'var(--color-surface-muted)'
  }
};
const divMxj7bjojUVariants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)',
    backgroundColor: 'var(--color-surface-muted)'
  }
};
const divMxj7beg4TVariants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)',
    backgroundColor: 'var(--color-surface-muted)'
  }
};
const frameMxj7dped11Variants = {
  default: {
    display: 'grid',
    WebkitBackdropFilter: 'blur(6.5px)'
  }
};
const divMxj7bwgaVVariants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)'
  }
};
const divMxj7c35gXVariants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)'
  }
};
const divMxj7c1naWVariants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)'
  }
};
const divMxj7d649YVariants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)'
  }
};
const divMxj7dblgZVariants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)'
  }
};
const divMxj7dcs110Variants = {
  default: {
    WebkitBackdropFilter: 'blur(21.5px)'
  }
};
const welcomePanelVariants = {
  default: {
    paddingTop: 'var(--space-0)',
    paddingRight: 'var(--space-0)',
    paddingBottom: 'var(--space-0)',
    paddingLeft: 'var(--space-0)'
  }
};
const workspaceContentVariants = {
  default: {
    backgroundColor: 'var(--color-surface)',
    paddingTop: 'var(--space-1xl)',
    paddingRight: 'var(--space-1xl)',
    paddingBottom: 'var(--space-1xl)',
    paddingLeft: 'var(--space-1xl)'
  }
};
const welcomeTitleVariants = {
  default: {
    fontFamily: 'var(--typo-heading-font)',
    fontWeight: 'var(--typo-heading-weight)',
    color: 'var(--typo-heading-color)',
    textTransform: 'var(--typo-heading-transform)',
    textDecoration: 'var(--typo-heading-decoration)',
    textShadow: 'var(--typo-heading-shadow)',
    fontSize: 'var(--typo-heading-size)',
    letterSpacing: 'var(--typo-heading-spacing)',
    lineHeight: 'var(--typo-heading-line-height)'
  }
};
const welcomeDescriptionVariants = {
  default: {
    flex: '1 0 0px',
    fontFamily: 'var(--typo-body-font)',
    fontWeight: 'var(--typo-body-weight)',
    color: 'var(--typo-body-color)',
    textTransform: 'var(--typo-body-transform)',
    textDecoration: 'var(--typo-body-decoration)',
    textShadow: 'var(--typo-body-shadow)',
    fontSize: 'var(--typo-body-size)',
    letterSpacing: 'var(--typo-body-spacing)',
    lineHeight: 'var(--typo-body-line-height)'
  }
};
const frameMxj8zh9k14Variants = {
  default: {
    left: '50%',
    transform: 'translateX(-50%) translateY(-50%)',
    top: '50%'
  }
};
const frameMxj916bk19Variants = {
  default: {
    flex: '0 0 auto'
  }
};
const frameMxj91hvs1aVariants = {
  default: {
    backgroundColor: 'var(--color-surface)',
    borderRadius: 'var(--radius-xs)',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    paddingTop: 'var(--space-md)',
    paddingBottom: 'var(--space-md)'
  }
};
const frameMxj8yxui13Variants = {
  default: {
    backgroundColor: 'var(--color-surface-muted)',
    paddingRight: '12px',
    paddingLeft: '12px',
    paddingTop: '12px',
    paddingBottom: '12px',
    borderRadius: 'var(--radius-sm)'
  }
};
const pMxj914ik18Variants = {
  default: {
    flex: '0 0 auto'
  }
};
const divMxj9dh1w1bVariants = {
  default: {
    borderRadius: 'var(--radius-sm)'
  }
};
const divMxj9y0241tVariants = {
  default: {
    display: 'grid'
  }
};
const frameMxgzntrf7Variants = {
  default: {
    flex: '0 0 auto'
  }
};
const divMxjbasts2lVariants = {
  default: {
    borderRadius: 'var(--radius-full)'
  }
};
const divMxjce5sw33Variants = {
  default: {
    paddingTop: 'var(--space-xs)',
    paddingRight: 'var(--space-xs)',
    paddingBottom: 'var(--space-xs)',
    paddingLeft: 'var(--space-xs)'
  }
};
const overlayDivMxjce5sw337Variants = {
  default: {
    backgroundColor: 'var(--color-surface-muted)',
    display: 'flex',
    borderRadius: 'var(--radius-sm)',
    paddingRight: 'var(--space-md)',
    paddingLeft: 'var(--space-md)',
    paddingTop: 'var(--space-md)',
    paddingBottom: 'var(--space-md)',
    borderWidth: 'var(--border-none-width)',
    borderStyle: 'var(--border-none-style)',
    borderColor: 'var(--border-none-color)'
  }
};
const divMxjcm1nr36Variants = {
  default: {
    flex: '0 0 auto',
    borderRadius: 'var(--radius-xs)',
    paddingRight: 'var(--space-sm)',
    paddingLeft: 'var(--space-sm)',
    paddingTop: 'var(--space-xs)',
    paddingBottom: 'var(--space-xs)'
  }
};
const h3Mxjcm1nr37Variants = {
  default: {
    flex: '1 0 0px',
    color: 'var(--typo-body-sm-color)',
    fontFamily: 'var(--typo-body-sm-font)',
    fontWeight: 'var(--typo-body-sm-weight)',
    textTransform: 'var(--typo-body-sm-transform)',
    textDecoration: 'var(--typo-body-sm-decoration)',
    textShadow: 'var(--typo-body-sm-shadow)',
    fontSize: 'var(--typo-body-sm-size)',
    letterSpacing: 'var(--typo-body-sm-spacing)',
    lineHeight: 'var(--typo-body-sm-line-height)'
  }
};
const frameMx58xoa76Variants = {
  default: {
    overflow: 'visible'
  }
};
const divMxjbasts2fVariants = {
  default: {
    rotate: 0
  }
};
const detMxkygj731Variants = {
  default: {
    alignSelf: 'stretch'
  }
};
const detMxkygj744Variants = {
  default: {}
};
const frameMxl766va2Variants = {
  default: {
    backgroundColor: 'var(--color-surface-muted)',
    borderRadius: 'var(--radius-xs)',
    paddingRight: 'var(--space-2xs)',
    paddingLeft: 'var(--space-2xs)',
    paddingTop: 'var(--space-2xs)',
    paddingBottom: 'var(--space-2xs)',
    overflowX: 'scroll',
    scrollbarWidth: 'none'
  }
};
const detMxkygj732Variants = {
  default: {
    padding: '0px'
  }
};
function FlowAgent({
  style,
  initialVariant = 'default',
  ...rest
}: {
  style?: React.CSSProperties;
  initialVariant?: string;
  [key: string]: any;
  layout?: import('framer-motion').HTMLMotionProps<'div'>['layout'];
}) {
  const [overlay_TabItemMxm1p9nj_1_3Open, setOverlay_TabItemMxm1p9nj_1_3Open] = useState(false);
  useLayoutEffect(() => {
    if (!overlay_TabItemMxm1p9nj_1_3Open) return;
    let seen = false;
    const position = () => {
      const overlay = ovFind('overlay-TabItem-mxm1p9nj-1-3');
      if (!overlay) return;
      const raw = JSON.parse(overlay.getAttribute('data-overlay') || '{}');
      let cfg = raw;
      if (raw.responsive) {
        const ww = window.innerWidth;
        const bps: number[] | undefined = raw.responsiveBp;
        const owning = bps && bps.length ? bps.filter(b => ww <= b).sort((a, b) => a - b)[0] : Object.keys(raw.responsive).map(Number).filter(n => ww <= n).sort((a, b) => a - b)[0];
        if (owning !== undefined && raw.responsive[owning]) cfg = {
          ...raw,
          ...raw.responsive[owning]
        };
      }
      const trigger = ovFind(cfg.triggerId);
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();
      const onScreen = trigger.getClientRects().length > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
      if (onScreen) seen = true;else if (seen) {
        setOverlay_TabItemMxm1p9nj_1_3Open(false);
        return;
      }
      if (cfg.nativeSurface) {
        const pad = cfg.collisionPadding ?? 16;
        const vertical = cfg.side !== 'left' && cfg.side !== 'right';
        const below = window.innerHeight - r.bottom - 8 - Math.max(0, cfg.offsetY || 0) - pad;
        const above = r.top - 8 - pad;
        if (cfg.collision !== 'none' && vertical) {
          const desired = overlay.scrollHeight;
          const preferred = cfg.side === 'top' ? above : below;
          const opposite = cfg.side === 'top' ? below : above;
          if (desired > preferred && opposite > preferred) cfg = {
            ...cfg,
            side: cfg.side === 'top' ? 'bottom' : 'top'
          };
          overlay.style.maxHeight = Math.max(0, cfg.side === 'top' ? above : below) + 'px';
        }
      }
      const w = overlay.offsetWidth,
        h = overlay.offsetHeight;
      const g = 8,
        ox = cfg.offsetX || 0,
        oy = cfg.offsetY || 0;
      let top, left;
      switch (cfg.side || 'bottom') {
        case 'top':
          top = r.top - h - g + oy;
          break;
        case 'left':
          top = r.top + oy;
          left = r.left - w - g + ox;
          break;
        case 'right':
          top = r.top + oy;
          left = r.right + g + ox;
          break;
        default:
          top = r.bottom + g + oy;
      }
      if (left === undefined) {
        if (cfg.align === 'center') left = r.left + r.width / 2 - w / 2 + ox;else if (cfg.align === 'end') left = r.right - w + ox;else left = r.left + ox;
      } else if (cfg.align === 'center') top = r.top + r.height / 2 - h / 2 + oy;else if (cfg.align === 'end') top = r.bottom - h + oy;
      if (cfg.collision !== 'none') {
        const pad = cfg.collisionPadding ?? 20;
        left = Math.min(Math.max(left, pad), window.innerWidth - w - pad);
        top = Math.min(Math.max(top, pad), window.innerHeight - h - pad);
      }
      const t = top + 'px',
        l = left + 'px';
      if (overlay.style.top !== t) overlay.style.top = t;
      if (overlay.style.left !== l) overlay.style.left = l;
    };
    const onOutside = (e: MouseEvent) => {
      if (!(e.target instanceof Node)) return;
      const ov = ovFind('overlay-TabItem-mxm1p9nj-1-3');
      if (ov && ov.contains(e.target)) return;
      const tid = ov ? JSON.parse(ov.getAttribute('data-overlay') || '{}').triggerId : null;
      const tr = tid ? ovFind(tid) : null;
      if (tr && tr.contains(e.target)) return;
      setOverlay_TabItemMxm1p9nj_1_3Open(false);
    };
    const lift = ovFind('overlay-TabItem-mxm1p9nj-1-3');
    if (lift && lift.showPopover) {
      try {
        if (!document.getElementById('rv-overlay-top-layer')) {
          const s = document.createElement('style');
          s.id = 'rv-overlay-top-layer';
          s.textContent = ':where([data-overlay][popover]){inset:auto;margin:0;padding:0;border:0;color:inherit;background:none;overflow:visible;width:auto;height:auto}';
          document.head.appendChild(s);
        }
        if (!lift.matches(':popover-open')) {
          lift.setAttribute('popover', 'manual');
          lift.showPopover();
        }
      } catch {}
    }
    position();
    let raf = requestAnimationFrame(function follow() {
      position();
      raf = requestAnimationFrame(follow);
    });
    document.addEventListener('mousedown', onOutside);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [overlay_TabItemMxm1p9nj_1_3Open]);
  const [overlay_TextareaMxmewhmt_1_1Open, setOverlay_TextareaMxmewhmt_1_1Open] = useState(false);
  useLayoutEffect(() => __okTyping(ovFind, "Textarea-mxmewhmt-1", "overlay-Textarea-mxmewhmt-1-1", setOverlay_TextareaMxmewhmt_1_1Open, {
    "chars": "/"
  }), []);
  useLayoutEffect(() => {
    if (!overlay_TextareaMxmewhmt_1_1Open) return;
    let seen = false;
    const position = () => {
      const overlay = ovFind('overlay-Textarea-mxmewhmt-1-1');
      if (!overlay) return;
      const raw = JSON.parse(overlay.getAttribute('data-overlay') || '{}');
      let cfg = raw;
      if (raw.responsive) {
        const ww = window.innerWidth;
        const bps: number[] | undefined = raw.responsiveBp;
        const owning = bps && bps.length ? bps.filter(b => ww <= b).sort((a, b) => a - b)[0] : Object.keys(raw.responsive).map(Number).filter(n => ww <= n).sort((a, b) => a - b)[0];
        if (owning !== undefined && raw.responsive[owning]) cfg = {
          ...raw,
          ...raw.responsive[owning]
        };
      }
      const trigger = ovFind(cfg.triggerId);
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();
      const onScreen = trigger.getClientRects().length > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
      if (onScreen) seen = true;else if (seen) {
        setOverlay_TextareaMxmewhmt_1_1Open(false);
        return;
      }
      if (cfg.nativeSurface) {
        const pad = cfg.collisionPadding ?? 16;
        const vertical = cfg.side !== 'left' && cfg.side !== 'right';
        const below = window.innerHeight - r.bottom - 8 - Math.max(0, cfg.offsetY || 0) - pad;
        const above = r.top - 8 - pad;
        if (cfg.collision !== 'none' && vertical) {
          const desired = overlay.scrollHeight;
          const preferred = cfg.side === 'top' ? above : below;
          const opposite = cfg.side === 'top' ? below : above;
          if (desired > preferred && opposite > preferred) cfg = {
            ...cfg,
            side: cfg.side === 'top' ? 'bottom' : 'top'
          };
          overlay.style.maxHeight = Math.max(0, cfg.side === 'top' ? above : below) + 'px';
        }
      }
      const w = overlay.offsetWidth,
        h = overlay.offsetHeight;
      const g = 8,
        ox = cfg.offsetX || 0,
        oy = cfg.offsetY || 0;
      let top, left;
      switch (cfg.side || 'bottom') {
        case 'top':
          top = r.top - h - g + oy;
          break;
        case 'left':
          top = r.top + oy;
          left = r.left - w - g + ox;
          break;
        case 'right':
          top = r.top + oy;
          left = r.right + g + ox;
          break;
        default:
          top = r.bottom + g + oy;
      }
      if (left === undefined) {
        if (cfg.align === 'center') left = r.left + r.width / 2 - w / 2 + ox;else if (cfg.align === 'end') left = r.right - w + ox;else left = r.left + ox;
      } else if (cfg.align === 'center') top = r.top + r.height / 2 - h / 2 + oy;else if (cfg.align === 'end') top = r.bottom - h + oy;
      if (cfg.collision !== 'none') {
        const pad = cfg.collisionPadding ?? 20;
        left = Math.min(Math.max(left, pad), window.innerWidth - w - pad);
        top = Math.min(Math.max(top, pad), window.innerHeight - h - pad);
      }
      const t = top + 'px',
        l = left + 'px';
      if (overlay.style.top !== t) overlay.style.top = t;
      if (overlay.style.left !== l) overlay.style.left = l;
    };
    const onOutside = (e: MouseEvent) => {
      if (!(e.target instanceof Node)) return;
      const ov = ovFind('overlay-Textarea-mxmewhmt-1-1');
      if (ov && ov.contains(e.target)) return;
      const tid = ov ? JSON.parse(ov.getAttribute('data-overlay') || '{}').triggerId : null;
      const tr = tid ? ovFind(tid) : null;
      if (tr && tr.contains(e.target)) return;
      setOverlay_TextareaMxmewhmt_1_1Open(false);
    };
    const lift = ovFind('overlay-Textarea-mxmewhmt-1-1');
    if (lift && lift.showPopover) {
      try {
        if (!document.getElementById('rv-overlay-top-layer')) {
          const s = document.createElement('style');
          s.id = 'rv-overlay-top-layer';
          s.textContent = ':where([data-overlay][popover]){inset:auto;margin:0;padding:0;border:0;color:inherit;background:none;overflow:visible;width:auto;height:auto}';
          document.head.appendChild(s);
        }
        if (!lift.matches(':popover-open')) {
          lift.setAttribute('popover', 'manual');
          lift.showPopover();
        }
      } catch {}
    }
    position();
    let raf = requestAnimationFrame(function follow() {
      position();
      raf = requestAnimationFrame(follow);
    });
    document.addEventListener('mousedown', onOutside);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [overlay_TextareaMxmewhmt_1_1Open]);
  const __revymeLogicScopeId = useRevymeComponentLogic([{
    id: "7b4dd23e-f031-4b84-b253-87cc67dc4199",
    sourceId: "TabItem-mxm1p9nj-1",
    trigger: "click",
    match: "all",
    conditions: [],
    actions: [{
      targetId: "div-mxlboxj9-d",
      kind: "show",
      value: ""
    }, {
      targetId: "det-mxkygj74-4",
      kind: "hide",
      value: ""
    }],
    otherwise: []
  }, {
    id: "14770295-2ce0-4172-ac9a-4b6f5cf82568",
    sourceId: "TabItem-mxl7qa5i-9",
    trigger: "click",
    match: "all",
    conditions: [],
    actions: [{
      targetId: "det-mxkygj74-4",
      kind: "show",
      value: "",
      textAnimation: undefined,
      prop: undefined
    }, {
      targetId: "div-mxlboxj9-d",
      kind: "hide",
      value: "",
      textAnimation: undefined,
      prop: undefined
    }],
    otherwise: []
  }]);
  const [__rvVisible, setRvVisible] = __rvVisibilityReact.useState(() => new Set<string>());
  __rvVisibilityReact.useLayoutEffect(() => {
    const __rvOwner = Array.from(document.querySelectorAll('[data-revyme-logic-scope]')).find(n => n.getAttribute('data-revyme-logic-scope') === __revymeLogicScopeId);
    if (!__rvOwner) return;
    const ids = new Set(["div-mxlboxj9-d"]);
    const receive = (event: Event) => {
      const {
        targetId,
        kind
      } = (event as CustomEvent).detail;
      if (!ids.has(targetId)) return;
      event.preventDefault();
      setRvVisible(current => {
        if (current.has(targetId) === (kind === 'show')) return current;
        const next = new Set(current);
        if (kind === 'show') next.add(targetId);else next.delete(targetId);
        return next;
      });
    };
    __rvOwner.addEventListener('revyme:visibility', receive);
    return () => __rvOwner.removeEventListener('revyme:visibility', receive);
  }, [__revymeLogicScopeId]);
  const [overlayFrameMxj6wxs1J_2Open, setOverlayFrameMxj6wxs1J_2Open] = useState(false);
  useEffect(() => {
    const cleanupNativeTrigger = (() => {
      const trigger = () => ovFind("frame-mxj6wxs1-j");
      const surface = () => ovFind("overlay-frame-mxj6wxs1-j-2");
      const config = {
        "targetId": "overlay-frame-mxj6wxs1-j-2",
        "trigger": "click",
        "dismiss": "outside"
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const contains = (el: Element | null, target: EventTarget | null) => !!el && target instanceof Node && el.contains(target);
      const inTrigger = (target: EventTarget | null) => contains(trigger(), target) && !contains(surface(), target);
      const inSurface = (target: EventTarget | null) => contains(surface(), target);
      const inside = (target: EventTarget | null) => inTrigger(target) || inSurface(target);
      const cancel = () => {
        clearTimeout(timer);
      };
      const closeSoon = () => {
        cancel();
        timer = setTimeout(() => setOverlayFrameMxj6wxs1J_2Open(false), 220);
      };
      const onClick = (e: MouseEvent) => {
        if (config.trigger !== 'click' || !inTrigger(e.target) || typeof e.button === 'number' && e.button !== 0) return;
        if (e.target instanceof Element && e.target.closest(':disabled,[aria-disabled="true"]')) return;
        // A label forwards its activation to the associated input. Process
        // the control click only when it will also reach this trigger.
        const label = e.target instanceof Element ? e.target.closest('label') : null;
        const control = label?.control;
        if (control && inTrigger(control) && !contains(control, e.target) && !(e.target instanceof Element && e.target.closest('a[href],button,select,textarea,input'))) return;
        cancel();
        // Defer the parent render until React has committed the form control's change.
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
          timer = setTimeout(() => setOverlayFrameMxj6wxs1J_2Open(!overlayFrameMxj6wxs1J_2Open), 0);
        } else setOverlayFrameMxj6wxs1J_2Open(!overlayFrameMxj6wxs1J_2Open);
      };
      const onOver = (e: MouseEvent) => {
        if (config.trigger !== 'hover' || !inside(e.target)) return;
        cancel();
        if (!overlayFrameMxj6wxs1J_2Open && inTrigger(e.target)) setOverlayFrameMxj6wxs1J_2Open(true);
      };
      const onOut = (e: MouseEvent) => {
        if (config.trigger === 'hover' && inside(e.target) && !inside(e.relatedTarget)) closeSoon();
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && overlayFrameMxj6wxs1J_2Open && config.dismiss !== 'click') {
          const el = surface();
          if (el && JSON.parse(el.getAttribute('data-overlay') || '{}').dismissible !== false) setOverlayFrameMxj6wxs1J_2Open(false);
        }
      };
      document.addEventListener('click', onClick, true);
      document.addEventListener('mouseover', onOver, true);
      document.addEventListener('mouseout', onOut, true);
      document.addEventListener('keydown', onKey);
      return () => {
        cancel();
        document.removeEventListener('click', onClick, true);
        document.removeEventListener('mouseover', onOver, true);
        document.removeEventListener('mouseout', onOut, true);
        document.removeEventListener('keydown', onKey);
      };
    })();
    const cleanupOverlay = (() => {
      if (!overlayFrameMxj6wxs1J_2Open) return;
      const overlay = ovFind('overlay-frame-mxj6wxs1-j-2');
      if (!overlay) return;
      if (overlay && overlay.showPopover) {
        try {
          if (!document.getElementById('rv-overlay-top-layer')) {
            const s = document.createElement('style');
            s.id = 'rv-overlay-top-layer';
            s.textContent = ':where([data-overlay][popover]){inset:auto;margin:0;padding:0;border:0;color:inherit;background:none;overflow:visible;width:auto;height:auto}';
            document.head.appendChild(s);
          }
          if (!overlay.matches(':popover-open')) {
            overlay.setAttribute('popover', 'manual');
            overlay.showPopover();
          }
        } catch {}
      }
      const cfg = JSON.parse(overlay.getAttribute('data-overlay') || '{}');
      if (cfg.fill) overlay.style.backgroundColor = cfg.fill;
      if (cfg.zIndex != null) overlay.style.zIndex = String(cfg.zIndex);
      const onBackdrop = (e: MouseEvent) => {
        if (e.target === overlay && cfg.dismissible !== false) setOverlayFrameMxj6wxs1J_2Open(false);
      };
      overlay.addEventListener('mousedown', onBackdrop);
      const previousFocus = document.activeElement as HTMLElement | null;
      const dialog = cfg.nativeSurface ? overlay.querySelector<HTMLElement>('[role="dialog"]') : null;
      const focusables = () => dialog ? Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')).filter(e => e.getClientRects().length) : [];
      if (dialog) {
        dialog.style.outline = 'none';
        (focusables()[0] || dialog).focus();
      }
      const onKey = (e: KeyboardEvent) => {
        if (!dialog) return;
        if (e.key === 'Escape' && cfg.dismissible !== false) {
          e.preventDefault();
          setOverlayFrameMxj6wxs1J_2Open(false);
        }
        if (e.key === 'Tab') {
          const items = focusables();
          if (!items.length) {
            e.preventDefault();
            dialog.focus();
            return;
          }
          const first = items[0],
            last = items[items.length - 1];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };
      if (dialog) document.addEventListener('keydown', onKey);
      const prevOverflow = document.body.style.overflow;
      if (cfg.pageScroll !== 'auto') document.body.style.overflow = 'hidden';
      return () => {
        overlay.removeEventListener('mousedown', onBackdrop);
        if (dialog) {
          document.removeEventListener('keydown', onKey);
          if (previousFocus && previousFocus.isConnected) previousFocus.focus();
        }
        document.body.style.overflow = prevOverflow;
      };
    })();
    return () => {
      cleanupNativeTrigger();
      if (typeof cleanupOverlay === "function") cleanupOverlay();
    };
  }, [overlayFrameMxj6wxs1J_2Open]);
  const [overlayDivMxjce5sw_33_7Open, setOverlayDivMxjce5sw_33_7Open] = useState(false);
  useLayoutEffect(() => {
    if (!overlayDivMxjce5sw_33_7Open) return;
    let seen = false;
    const position = () => {
      const overlay = ovFind('overlay-div-mxjce5sw-33-7');
      if (!overlay) return;
      const raw = JSON.parse(overlay.getAttribute('data-overlay') || '{}');
      let cfg = raw;
      if (raw.responsive) {
        const ww = window.innerWidth;
        const bps: number[] | undefined = raw.responsiveBp;
        const owning = bps && bps.length ? bps.filter(b => ww <= b).sort((a, b) => a - b)[0] : Object.keys(raw.responsive).map(Number).filter(n => ww <= n).sort((a, b) => a - b)[0];
        if (owning !== undefined && raw.responsive[owning]) cfg = {
          ...raw,
          ...raw.responsive[owning]
        };
      }
      const trigger = ovFind(cfg.triggerId);
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();
      const onScreen = trigger.getClientRects().length > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
      if (onScreen) seen = true;else if (seen) {
        setOverlayDivMxjce5sw_33_7Open(false);
        return;
      }
      if (cfg.nativeSurface) {
        const pad = cfg.collisionPadding ?? 16;
        const vertical = cfg.side !== 'left' && cfg.side !== 'right';
        const below = window.innerHeight - r.bottom - 8 - Math.max(0, cfg.offsetY || 0) - pad;
        const above = r.top - 8 - pad;
        if (cfg.collision !== 'none' && vertical) {
          const desired = overlay.scrollHeight;
          const preferred = cfg.side === 'top' ? above : below;
          const opposite = cfg.side === 'top' ? below : above;
          if (desired > preferred && opposite > preferred) cfg = {
            ...cfg,
            side: cfg.side === 'top' ? 'bottom' : 'top'
          };
          overlay.style.maxHeight = Math.max(0, cfg.side === 'top' ? above : below) + 'px';
        }
      }
      const w = overlay.offsetWidth,
        h = overlay.offsetHeight;
      const g = 8,
        ox = cfg.offsetX || 0,
        oy = cfg.offsetY || 0;
      let top, left;
      switch (cfg.side || 'bottom') {
        case 'top':
          top = r.top - h - g + oy;
          break;
        case 'left':
          top = r.top + oy;
          left = r.left - w - g + ox;
          break;
        case 'right':
          top = r.top + oy;
          left = r.right + g + ox;
          break;
        default:
          top = r.bottom + g + oy;
      }
      if (left === undefined) {
        if (cfg.align === 'center') left = r.left + r.width / 2 - w / 2 + ox;else if (cfg.align === 'end') left = r.right - w + ox;else left = r.left + ox;
      } else if (cfg.align === 'center') top = r.top + r.height / 2 - h / 2 + oy;else if (cfg.align === 'end') top = r.bottom - h + oy;
      if (cfg.collision !== 'none') {
        const pad = cfg.collisionPadding ?? 20;
        left = Math.min(Math.max(left, pad), window.innerWidth - w - pad);
        top = Math.min(Math.max(top, pad), window.innerHeight - h - pad);
      }
      const t = top + 'px',
        l = left + 'px';
      if (overlay.style.top !== t) overlay.style.top = t;
      if (overlay.style.left !== l) overlay.style.left = l;
    };
    const onOutside = (e: MouseEvent) => {
      if (!(e.target instanceof Node)) return;
      const ov = ovFind('overlay-div-mxjce5sw-33-7');
      if (ov && ov.contains(e.target)) return;
      const tid = ov ? JSON.parse(ov.getAttribute('data-overlay') || '{}').triggerId : null;
      const tr = tid ? ovFind(tid) : null;
      if (tr && tr.contains(e.target)) return;
      setOverlayDivMxjce5sw_33_7Open(false);
    };
    const lift = ovFind('overlay-div-mxjce5sw-33-7');
    if (lift && lift.showPopover) {
      try {
        if (!document.getElementById('rv-overlay-top-layer')) {
          const s = document.createElement('style');
          s.id = 'rv-overlay-top-layer';
          s.textContent = ':where([data-overlay][popover]){inset:auto;margin:0;padding:0;border:0;color:inherit;background:none;overflow:visible;width:auto;height:auto}';
          document.head.appendChild(s);
        }
        if (!lift.matches(':popover-open')) {
          lift.setAttribute('popover', 'manual');
          lift.showPopover();
        }
      } catch {}
    }
    position();
    let raf = requestAnimationFrame(function follow() {
      position();
      raf = requestAnimationFrame(follow);
    });
    document.addEventListener('mousedown', onOutside);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [overlayDivMxjce5sw_33_7Open]);
  const [divMxjifli0BOpen, setDivMxjifli0BOpen] = useState(false);
  useLayoutEffect(() => {
    if (!divMxjifli0BOpen) return;
    let seen = false;
    const position = () => {
      const overlay = ovFind('div-mxjifli0-b');
      if (!overlay) return;
      const raw = JSON.parse(overlay.getAttribute('data-overlay') || '{}');
      let cfg = raw;
      if (raw.responsive) {
        const ww = window.innerWidth;
        const bps: number[] | undefined = raw.responsiveBp;
        const owning = bps && bps.length ? bps.filter(b => ww <= b).sort((a, b) => a - b)[0] : Object.keys(raw.responsive).map(Number).filter(n => ww <= n).sort((a, b) => a - b)[0];
        if (owning !== undefined && raw.responsive[owning]) cfg = {
          ...raw,
          ...raw.responsive[owning]
        };
      }
      const trigger = ovFind(cfg.triggerId);
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();
      const onScreen = trigger.getClientRects().length > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
      if (onScreen) seen = true;else if (seen) {
        setDivMxjifli0BOpen(false);
        return;
      }
      if (cfg.nativeSurface) {
        const pad = cfg.collisionPadding ?? 16;
        const vertical = cfg.side !== 'left' && cfg.side !== 'right';
        const below = window.innerHeight - r.bottom - 8 - Math.max(0, cfg.offsetY || 0) - pad;
        const above = r.top - 8 - pad;
        if (cfg.collision !== 'none' && vertical) {
          const desired = overlay.scrollHeight;
          const preferred = cfg.side === 'top' ? above : below;
          const opposite = cfg.side === 'top' ? below : above;
          if (desired > preferred && opposite > preferred) cfg = {
            ...cfg,
            side: cfg.side === 'top' ? 'bottom' : 'top'
          };
          overlay.style.maxHeight = Math.max(0, cfg.side === 'top' ? above : below) + 'px';
        }
      }
      const w = overlay.offsetWidth,
        h = overlay.offsetHeight;
      const g = 8,
        ox = cfg.offsetX || 0,
        oy = cfg.offsetY || 0;
      let top, left;
      switch (cfg.side || 'bottom') {
        case 'top':
          top = r.top - h - g + oy;
          break;
        case 'left':
          top = r.top + oy;
          left = r.left - w - g + ox;
          break;
        case 'right':
          top = r.top + oy;
          left = r.right + g + ox;
          break;
        default:
          top = r.bottom + g + oy;
      }
      if (left === undefined) {
        if (cfg.align === 'center') left = r.left + r.width / 2 - w / 2 + ox;else if (cfg.align === 'end') left = r.right - w + ox;else left = r.left + ox;
      } else if (cfg.align === 'center') top = r.top + r.height / 2 - h / 2 + oy;else if (cfg.align === 'end') top = r.bottom - h + oy;
      if (cfg.collision !== 'none') {
        const pad = cfg.collisionPadding ?? 20;
        left = Math.min(Math.max(left, pad), window.innerWidth - w - pad);
        top = Math.min(Math.max(top, pad), window.innerHeight - h - pad);
      }
      const t = top + 'px',
        l = left + 'px';
      if (overlay.style.top !== t) overlay.style.top = t;
      if (overlay.style.left !== l) overlay.style.left = l;
    };
    const onOutside = (e: MouseEvent) => {
      if (!(e.target instanceof Node)) return;
      const ov = ovFind('div-mxjifli0-b');
      if (ov && ov.contains(e.target)) return;
      const tid = ov ? JSON.parse(ov.getAttribute('data-overlay') || '{}').triggerId : null;
      const tr = tid ? ovFind(tid) : null;
      if (tr && tr.contains(e.target)) return;
      setDivMxjifli0BOpen(false);
    };
    const lift = ovFind('div-mxjifli0-b');
    if (lift && lift.showPopover) {
      try {
        if (!document.getElementById('rv-overlay-top-layer')) {
          const s = document.createElement('style');
          s.id = 'rv-overlay-top-layer';
          s.textContent = ':where([data-overlay][popover]){inset:auto;margin:0;padding:0;border:0;color:inherit;background:none;overflow:visible;width:auto;height:auto}';
          document.head.appendChild(s);
        }
        if (!lift.matches(':popover-open')) {
          lift.setAttribute('popover', 'manual');
          lift.showPopover();
        }
      } catch {}
    }
    position();
    let raf = requestAnimationFrame(function follow() {
      position();
      raf = requestAnimationFrame(follow);
    });
    document.addEventListener('mousedown', onOutside);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [divMxjifli0BOpen]);
  const ovRootRef = useRef<HTMLDivElement | null>(null);
  const ovGrace = useRef({});
  const ovFind = (id: string) => {
    const r = ovRootRef.current;
    if (!r) return null;
    if (r.getAttribute('data-mroot') === id || r.getAttribute('data-id') === id) return r;
    return r.querySelector<HTMLElement>('[data-id="' + id + '"]');
  };
  return <LayoutGroup>
    <motion.div layoutScroll={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky'} layout={(style as any)?.position === 'fixed' || (style as any)?.position === 'sticky' ? "size" : true} data-id="dup-mx58rsga-4" ref={ovRootRef} {...rest} data-mroot="dup-mx58rsga-4" data-name="body" style={{
      width: '1140px',
      position: 'absolute',
      borderRadius: "0px",
      overflow: 'visible',
      flex: '0 0 auto',
      height: '850px',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      display: 'flex',
      paddingBottom: "var(--space-0)",
      paddingRight: "var(--space-0)",
      order: '1',
      minWidth: '0px',
      alignSelf: 'stretch',
      ...style
    }} data-revyme-logic-scope={__revymeLogicScopeId}>
          
  
        <motion.div layout={true} data-id="frame-mx58xoa7-6" variants={frameMx58xoa76Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1tidqce">
    <motion.aside data-id="det-mxkygj73-1" variants={detMxkygj731Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} layout={true} data-mroot="context-sidebar" data-name="SettingAgent" className="rv-style-152ci4p">
    <motion.div layout={true} data-id="frame-mxmnkxy6-1" data-name="Frame" className="rv-style-1tl7q4e">
    <motion.span data-id="det-mxkygj73-2" variants={detMxkygj732Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} layout={true} data-name="Projetos" className="rv-style-2xjlzw">Configuração</motion.span>
  </motion.div>
                
            
                                            
            
        
    
    
    <motion.div layout={true} data-id="frame-mxl766va-2" variants={frameMxl766va2Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Tab" className="rv-style-x75xb3">
    
      
    <TabItem initialVariant="default-active" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M10%2015h4m.5-10.942l.571-1.429a1%201%200%200%201%201.3-.558l5%202a1%201%200%200%201%20.549.534a.88.88%200%200%201%20.01.765l-2.332%205.83%22%2F%3E%3Cpath%20d%3D%22M15.634%2011a2%202%200%200%200-.186-.34l-1.17-1.757l1.31-1.656a2%202%200%200%200-2.109-3.165l-2.032.57l-1.17-1.758a2%202%200%200%200-3.664%201.028l-.086%202.11l-2.032.568a2%202%200%200%200-.155%203.8l1.617.6M4%2012.006A1%201%200%200%201%204.994%2011H19a1%201%200%200%201%201%201v7a2%202%200%200%201-2%202H6a2%202%200%200%201-2-2z%22%2F%3E%3C%2Fg%3E" content="Modelo" hide1={true} hide={false} data-id="TabItem-mxl7qa5i-9" layout={true} data-name="TabModel" style={{
              position: 'relative',
              flex: '0 0 auto',
              order: '0'
            }} __revymeLogicId="TabItem-mxl7qa5i-9"></TabItem>
        
    <TabItem iconData="%3Cpath%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%20d%3D%22M12%2019h8M4%2017l6-6l-6-6%22%2F%3E" content="Prompt" data-id="TabItem-mxm1p9nj-1" layout={true} data-name="TabPrompt" style={{
              position: 'relative',
              width: 'min-content',
              height: '40px',
              flex: '0 0 auto',
              order: '1'
            }} __revymeLogicId="TabItem-mxm1p9nj-1" data-overlay-trigger='{"targetId":"overlay-TabItem-mxm1p9nj-1-3","trigger":"click","dismiss":"outside"}' onClick={() => setOverlay_TabItemMxm1p9nj_1_3Open(!overlay_TabItemMxm1p9nj_1_3Open)}></TabItem>
      <AnimatePresence>{overlay_TabItemMxm1p9nj_1_3Open && <motion.div key="overlay-TabItem-mxm1p9nj-1-3" data-id="overlay-TabItem-mxm1p9nj-1-3" data-name="Overlay" data-overlay='{"type":"relative","triggerId":"TabItem-mxm1p9nj-1","side":"bottom","align":"center","offsetX":0,"offsetY":10}' initial={{
                opacity: 0,
                y: 20
              }} animate={{
                opacity: 1,
                y: 0
              }} exit={{
                opacity: 0,
                y: 20
              }} className="rv-style-iy3p17">
        </motion.div>}</AnimatePresence>
      
      
    
    <TabItem data-id="TabItem-mxm1qnfq-3" layout={true} data-name="TabItem" style={{
              position: 'relative',
              width: 'min-content',
              height: '40px',
              flex: '0 0 auto',
              order: '2'
            }}></TabItem></motion.div><motion.div data-id="det-mxkygj74-4" variants={detMxkygj744Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} layout={true} data-name="PanelModel" key="det-mxkygj74-4" data-revyme-logic-id="det-mxkygj74-4" className="rv-style-1r5iqia">
            
            
      
    <Accordion data-id="det-mxkygj76-n" layout={true} data-name="accordion" style={{
              position: "relative",
              order: "1",
              flex: '0 0 auto'
            }}><__RevymeNativeMotion.div data-id="slot-mxla1tsf-4" layout={true} data-name="Content Slot" data-slot-content="frame-mxl9qoq3-5" className="rv-style-g7z407">
    
    
    <ModeloOptions data-id="ModeloOptions-mxla3fz6-6" layout={true} data-name="ModeloOptions" style={{
                  position: 'relative',
                  flex: '0 0 auto',
                  order: '0',
                  width: '100%',
                  height: '35px'
                }}></ModeloOptions>
    <ModeloOptions data-id="ModeloOptions-mxladwlt-c" layout={true} data-name="ModeloOptions" style={{
                  position: 'relative',
                  flex: '0 0 auto',
                  width: '100%',
                  order: '1',
                  height: '35px'
                }}></ModeloOptions></__RevymeNativeMotion.div></Accordion>
  
    <div data-id="det-mxkygj77-x" data-name="Provedor · Tongyi" className="rv-style-1cloed9">
                <div data-id="det-mxkygj77-y" data-name="Cabeçalho do provedor" className="rv-style-uhllg">
                  <span data-id="det-mxkygj77-z" data-name="Tongyi" className="rv-style-184ylrq">
                    Tongyi ▾
                  </span>
                  <span data-id="det-mxkygj77-10" data-name="AI credits" className="rv-style-1ad1l9b">
                    ◉ AI credits ▾
                  </span>
                </div>
                <button data-id="det-mxkygj77-11" data-name="qwen3.7-max" type="button" className="rv-style-1azzl9w">
                  <span data-id="det-mxkygj78-12" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                    ✿
                  </span>
                  <span data-id="det-mxkygj78-13" data-name="Nome do modelo" className="rv-style-di290x">
                    qwen3.7-max
                  </span>
                  <span data-id="det-mxkygj78-14" data-name="Indicador do catálogo" aria-hidden="true" className="rv-style-m8s74">
                    ♢
                  </span>
                </button>
                <button data-id="det-mxkygj78-15" data-name="qwen3.7-plus" type="button" className="rv-style-18e99h5">
                  <span data-id="det-mxkygj78-16" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                    ✿
                  </span>
                  <span data-id="det-mxkygj78-17" data-name="Nome do modelo" className="rv-style-di290x">
                    qwen3.7-plus
                  </span>
                </button>
                <button data-id="det-mxkygj78-18" data-name="qwen3.6-plus" type="button" className="rv-style-1gas5yi">
                  <span data-id="det-mxkygj78-19" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                    ✿
                  </span>
                  <span data-id="det-mxkygj78-1a" data-name="Nome do modelo" className="rv-style-di290x">
                    qwen3.6-plus
                  </span>
                </button>
                <button data-id="det-mxkygj78-1b" data-name="qwen3.6-flash" type="button" className="rv-style-ac2zcf">
                  <span data-id="det-mxkygj79-1c" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                    ✿
                  </span>
                  <span data-id="det-mxkygj79-1d" data-name="Nome do modelo" className="rv-style-di290x">
                    qwen3.6-flash
                  </span>
                </button>
              </div>
                                      <button data-id="det-mxkygj79-1l" data-name="Configurações do provedor de modelo" type="button" className="rv-style-u2iv8o">
              <span data-id="det-mxkygj7a-1m" data-name="Ícone de ajustes" aria-hidden="true" className="rv-style-vzzyzr">
                ☷
              </span>
              <span data-id="det-mxkygj7a-1n" data-name="Texto · Configurações do provedor" className="rv-style-1e3benu">
                Configurações do provedor de modelo
              </span>
            </button>
                                  </motion.div>
        
    
    
    <Textarea appearance="soft" variant="brand" autoResize={true} showCounter={false} showLabel={false} data-id="Textarea-mxmewhmt-1" layout={true} data-name="Textarea" style={{
            width: '380px',
            flex: '0 0 auto',
            position: 'relative',
            order: '3',
            height: '147px'
          }} data-overlay-trigger='{"targetId":"overlay-Textarea-mxmewhmt-1-1","trigger":"typing","typing":"%7B%22chars%22%3A%22%2F%22%2C%22filter%22%3Atrue%2C%22action%22%3Atrue%2C%22items%22%3A%22%2F%20Habilidades%5Cn%2F%20Ferramentas%5Cn%40%20Arquivos%5Cn%40%20Recupera%C3%A7%C3%A3o%20de%20conhecimento%22%7D","dismiss":"outside"}'></Textarea>
      <AnimatePresence>{overlay_TextareaMxmewhmt_1_1Open && <motion.div key="overlay-Textarea-mxmewhmt-1-1" data-id="overlay-Textarea-mxmewhmt-1-1" data-name="Overlay" data-overlay='{"type":"relative","triggerId":"Textarea-mxmewhmt-1","side":"bottom","align":"center","offsetX":0,"offsetY":10}' initial={{
              opacity: 0,
              y: 20
            }} animate={{
              opacity: 1,
              y: 0
            }} exit={{
              opacity: 0,
              y: 20
            }} className="rv-style-iy3p17">
        </motion.div>}</AnimatePresence><AnimatePresence mode="popLayout">{__rvVisible.has("div-mxlboxj9-d") && <motion.div layout={true} data-id="div-mxlboxj9-d" data-name="PanelPrompt" key="div-mxlboxj9-d" data-revyme-logic-id="div-mxlboxj9-d" className="rv-style-1oxirgj">
        <Accordion data-id="Accordion-mxlboxj9-e" data-name="accordion" style={{
                position: 'relative',
                order: '1',
                flex: '0 0 auto'
              }}>
          <motion.div layout={true} data-id="div-mxlboxj9-f" data-name="Content Slot" data-slot-content="frame-mxl9qoq3-5" className="rv-style-1rkggau">
                        
    <Prompt data-id="Prompt-mxlbqdst-12" layout={true} data-name="Prompt" style={{
                    position: 'relative',
                    flex: '0 0 auto',
                    width: '100%',
                    order: '0'
                  }}></Prompt>          
    <Prompt data-id="Prompt-mxlbr1ad-13" layout={true} data-name="Prompt" style={{
                    position: 'relative',
                    flex: '0 0 auto',
                    width: '100%',
                    order: '1'
                  }}></Prompt></motion.div>
        </Accordion>
                      </motion.div>}</AnimatePresence></motion.aside>
          
        <motion.main layout={true} data-id="workspace-content" variants={workspaceContentVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Conteúdo inicial" className="rv-style-1t3y6jp">
    <AnimatePresence mode="popLayout">{false && <motion.section layout={true} data-id="welcome-panel" variants={welcomePanelVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="empty" key="welcome-panel" className="rv-style-d7rxlp">
          
        
        
    
    
    
    <AnimatePresence mode="popLayout">{false && <motion.div layout={true} data-id="frame-mxj77q56-r" variants={frameMxj77q56RVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="empty" key="frame-mxj77q56-r" className="rv-style-1x9ev67">
      
      
    
    <motion.div layout={true} data-id="frame-mxj7dped-11" variants={frameMxj7dped11Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1ylpavg">
    <motion.div layout={true} data-id="frame-mxj7al1a-s" variants={frameMxj7al1aSVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1uufc2p"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7beg4-t" variants={divMxj7beg4TVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1rit7er"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7bjoj-u" variants={divMxj7bjojUVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1rit7er"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7bwga-v" variants={divMxj7bwgaVVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-lwr1aj"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7c35g-x" variants={divMxj7c35gXVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-lwr1aj"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7c1na-w" variants={divMxj7c1naWVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-lwr1aj"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7d649-y" variants={divMxj7d649YVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-lwr1aj"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7dblg-z" variants={divMxj7dblgZVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-lwr1aj"></motion.div>
  
    <motion.div layout={true} data-id="div-mxj7dcs1-10" variants={divMxj7dcs110Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-lwr1aj"></motion.div>
  </motion.div></motion.div>}</AnimatePresence>
    
    <motion.div layout={true} data-id="frame-mxj8zh9k-14" variants={frameMxj8zh9k14Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-zy9a4l">
    
    <motion.h1 layout={true} data-id="welcome-title" variants={welcomeTitleVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Nenhum Projeto Selecionado" className="rv-style-1fa6lop">Ainda não há nenhum agent</motion.h1>
    <motion.div layout={true} data-id="frame-mxj8yxui-13" variants={frameMxj8yxui13Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-qwdqdx">
    
    <motion.div layout={true} data-id="frame-mxj916bk-19" variants={frameMxj916bk19Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1u4wjcp">
    <motion.p layout={true} data-id="p-mxj914ik-18" variants={pMxj914ik18Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Instruções para selecionar um projeto" className="rv-style-y2s4x6">
      <span className="rv-style-xtedrk">Comece com um workflow pré-criado. Ótimo para aprender Dify e padrões comuns.</span>
    </motion.p>
  
    <motion.p layout={true} data-id="welcome-description" variants={welcomeDescriptionVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Instruções para selecionar um projeto" className="rv-style-pb9p7p">Crie sei agente</motion.p>
  </motion.div>
    <motion.div layout={true} data-id="frame-mxj91hvs-1a" variants={frameMxj91hvs1aVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1ezp38m">
    <NativeIcon strokeWidth={1} data-id="NativeIcon-mxj90jgh-17" layout={true} data-name="a-arrow-up" iconName="a-arrow-up" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M12%208V4H8%22%2F%3E%3Crect%20width%3D%2216%22%20height%3D%2212%22%20x%3D%224%22%20y%3D%228%22%20rx%3D%222%22%2F%3E%3Cpath%20d%3D%22M2%2014h2m16%200h2m-7-1v2m-6-2v2%22%2F%3E%3C%2Fg%3E" style={{
                      width: '24px',
                      height: '24px',
                      flex: "0 0 auto",
                      position: "relative",
                      order: "0"
                    }}></NativeIcon>
  </motion.div>  </motion.div>
  
    
    <motion.div layout={true} data-id="div-mxj9dh1w-1b" variants={divMxj9dh1w1bVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1pk8nu">
        <motion.div layout={true} data-id="div-mxj9dh1w-1c" data-name="Frame" className="rv-style-1u4wjcp">
          <motion.p layout={true} data-id="p-mxj9dh1w-1d" data-name="Instruções para selecionar um projeto" className="rv-style-y2s4x6">
            <span className="rv-style-xtedrk">Comece com um workflow pré-criado. Ótimo para aprender Dify e padrões comuns.</span>
          </motion.p>
          <motion.p layout={true} data-id="p-mxj9dh1w-1e" data-name="Instruções para selecionar um projeto" className="rv-style-pb9p7p">
            Crie sei agente
          </motion.p>
        </motion.div>
        <motion.div layout={true} data-id="div-mxj9dh1w-1f" data-name="Frame" className="rv-style-belk5w">
          <NativeIcon strokeWidth={1} data-id="NativeIcon-mxj9dh1w-1g" data-name="a-arrow-up" iconName="a-arrow-up" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M21%208a2%202%200%200%200-1-1.73l-7-4a2%202%200%200%200-2%200l-7%204A2%202%200%200%200%203%208v8a2%202%200%200%200%201%201.73l7%204a2%202%200%200%200%202%200l7-4A2%202%200%200%200%2021%2016Z%22%2F%3E%3Cpath%20d%3D%22m3.3%207l8.7%205l8.7-5M12%2022V12%22%2F%3E%3C%2Fg%3E" style={{
                      width: '24px',
                      height: '24px',
                      flex: '0 0 auto',
                      position: 'relative',
                      order: '0'
                    }}></NativeIcon>
        </motion.div>
      </motion.div><motion.p layout={true} data-id="workspace-runtime-note" data-name="Aviso da prévia" className="rv-style-1nwwura">O seletor, a navegação e o cadastro dependem da sessão do Okestre.</motion.p>
    </motion.div>
        
        </motion.section>}</AnimatePresence>
    <motion.section layout={true} data-id="section-mxj9y024-1h" data-name="agents" key="section-mxj9y024-1h" className="rv-style-17u3y1r">
        <motion.div layout={true} data-id="div-mxj9y024-1i" data-name="empty" className="rv-style-53fz7t">
          <motion.div layout={true} data-id="div-mxj9y024-1j" data-name="Frame" className="rv-style-1ylpavg">
            <motion.div layout={true} data-id="div-mxj9y024-1k" data-name="Frame" className="rv-style-ldkrv5"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1l" data-name="Frame" className="rv-style-1rit7er"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1m" data-name="Frame" className="rv-style-1rit7er"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1n" data-name="Frame" className="rv-style-lwr1aj"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1o" data-name="Frame" className="rv-style-lwr1aj"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1p" data-name="Frame" className="rv-style-lwr1aj"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1q" data-name="Frame" className="rv-style-lwr1aj"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1r" data-name="Frame" className="rv-style-lwr1aj"></motion.div>
            <motion.div layout={true} data-id="div-mxj9y024-1s" data-name="Frame" className="rv-style-lwr1aj"></motion.div>
          </motion.div>
        </motion.div>
        
    <motion.div layout={true} data-id="frame-mxgzntrf-7" variants={frameMxgzntrf7Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-14o0bt9">
        
    
    
    <motion.div layout={true} data-id="frame-mxj6wxs1-j" variants={frameMxj6wxs1JVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="button" data-overlay-trigger='{"targetId":"overlay-frame-mxj6wxs1-j-2","trigger":"click","dismiss":"outside"}' className="rv-style-15bulh3">
    <motion.p layout={true} data-id="p-mxgyb6e3-4" variants={pMxgyb6e34Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Organize seus projetos e acompanhe suas tarefas em um só lugar." className="rv-style-hogrbu">Criar</motion.p>
  
    <NativeIcon color="var(--color-on-action)" strokeWidth={1.5} data-id="NativeIcon-mxj710ri-l" layout={true} data-name="a-arrow-down" iconName="a-arrow-down" iconData="%3Cpath%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%20d%3D%22M5%2012h14m-7-7v14%22%2F%3E" style={{
                  flex: '0 0 auto',
                  position: 'relative',
                  order: '0',
                  height: 'min-content',
                  aspectRatio: '1.00000 / 1',
                  width: '16px'
                }}></NativeIcon></motion.div>
      
    
    <AnimatePresence>{overlayFrameMxj6wxs1J_2Open && <motion.div key="overlay-frame-mxj6wxs1-j-2" data-id="overlay-frame-mxj6wxs1-j-2" data-name="Overlay" data-overlay='{"type":"fixed","nativeSurface":true,"collision":"auto","collisionPadding":16,"triggerId":"frame-mxj6wxs1-j","side":"bottom","align":"center","offsetX":0,"offsetY":10,"enterTransition":{"type":"tween","duration":"0.05","ease":"easeIn"},"exitTransition":{"type":"tween","duration":"0.05","ease":"easeIn"}}' initial={{
                  opacity: 0
                }} animate={{
                  opacity: 1
                }} exit={{
                  opacity: 0,
                  transition: {
                    type: 'tween',
                    duration: 0.05,
                    ease: 'easeIn'
                  }
                }} transition={{
                  type: 'tween',
                  duration: 0.05,
                  ease: 'easeIn'
                }} className="rv-style-ljvfi4"><motion.div data-id="overlay-frame-mxj6wxs1-j-2-content" data-name="Modal content" role="dialog" aria-modal="true" aria-label="Modal" tabIndex={-1} initial={{
                    opacity: 0,
                    scale: 0.96
                  }} animate={{
                    opacity: 1,
                    scale: 1
                  }} exit={{
                    opacity: 0,
                    scale: 0.96
                  }} transition={{
                    type: 'tween',
                    duration: 0.2
                  }} className="rv-style-vs7o5h"> <p data-id="overlay-frame-mxj6wxs1-j-2-text" data-name="Modal text">Criar agente</p><button data-id="overlay-frame-mxj6wxs1-j-2-close" data-name="Close modal" type="button" onClick={() => setOverlayFrameMxj6wxs1J_2Open(false)} className="rv-style-phgowz">Fechar</button></motion.div></motion.div>}</AnimatePresence>
      
      
        
              </motion.div><motion.div layout={true} data-id="div-mxj9y024-1t" variants={divMxj9y0241tVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-avx2yb">
                    
              
    
    <motion.div layout={true} data-id="div-mxjbasts-2e" data-name="Frame" className="rv-style-1mv2r9q">
        <motion.div layout={true} data-id="div-mxjbasts-2f" variants={divMxjbasts2fVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1ig59ci">
          <motion.p layout={true} data-id="p-mxjbasts-2g" data-name="Instruções para selecionar um projeto" className="rv-style-3zm4ex">
            Comece com um workflow pré-criado. Ótimo para aprender Dify e padrões comuns.
          </motion.p>
          <motion.h3 layout={true} data-id="h3-mxjbasts-2h" data-name="Instruções para selecionar um projeto" className="rv-style-18b8qk1">
            Front-end
          </motion.h3>
        </motion.div>
        <motion.div layout={true} data-id="div-mxjbasts-2i" data-name="Frame" className="rv-style-1tvqfxp">
          <motion.p layout={true} data-id="p-mxjbasts-2j" data-name="Instruções para selecionar um projeto" className="rv-style-1tl05o9">
            <span className="rv-style-xtedrk">11/12/2026</span>
          </motion.p>
          <NativeIcon strokeWidth={1} data-id="NativeIcon-mxjbasts-2k" layout={true} data-name="a-arrow-down" iconName="a-arrow-down" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Crect%20width%3D%228%22%20height%3D%228%22%20x%3D%223%22%20y%3D%223%22%20rx%3D%222%22%2F%3E%3Cpath%20d%3D%22M7%2011v4a2%202%200%200%200%202%202h4%22%2F%3E%3Crect%20width%3D%228%22%20height%3D%228%22%20x%3D%2213%22%20y%3D%2213%22%20rx%3D%222%22%2F%3E%3C%2Fg%3E" style={{
                    flex: '0 0 auto',
                    position: 'relative',
                    order: '0',
                    height: 'min-content',
                    aspectRatio: '1.00000 / 1',
                    width: '16px'
                  }}></NativeIcon>
        </motion.div>
        
    <motion.div layout={true} data-id="frame-mxjce7ym-35" data-name="Frame" className="rv-style-3ta2hd">
    <motion.div layout={true} data-id="div-mxjce5sw-33" variants={divMxjce5sw33Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" data-overlay-trigger='{"targetId":"overlay-div-mxjce5sw-33-7","trigger":"click","dismiss":"outside"}' onClick={() => setOverlayDivMxjce5sw_33_7Open(!overlayDivMxjce5sw_33_7Open)} role="button" tabIndex={0} onKeyDown={e => {
                    if (e.defaultPrevented || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.currentTarget.closest('[inert],[disabled],[aria-disabled=true]')) return;
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      if (e.repeat) return;
                      if (e.key === 'Enter') e.currentTarget.click();
                    }
                  }} onKeyUp={e => {
                    if (e.defaultPrevented || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.currentTarget.closest('[inert],[disabled],[aria-disabled=true]')) return;
                    if (e.key === ' ') {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }} className="rv-style-17e2g4d">
        <NativeIcon strokeWidth={2} data-id="NativeIcon-mxjce5sw-34" layout={true} data-name="a-arrow-up" color="var(--color-text)" iconName="a-arrow-up" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2212%22%20r%3D%221%22%2F%3E%3Ccircle%20cx%3D%2219%22%20cy%3D%2212%22%20r%3D%221%22%2F%3E%3Ccircle%20cx%3D%225%22%20cy%3D%2212%22%20r%3D%221%22%2F%3E%3C%2Fg%3E" style={{
                      flex: '0 0 auto',
                      position: 'relative',
                      order: '0',
                      transformBox: 'fill-box',
                      transformOrigin: '50% 50%',
                      rotate: -1,
                      height: 'fit-content',
                      width: 'fit-content'
                    }}></NativeIcon>
      </motion.div>
      <AnimatePresence>{overlayDivMxjce5sw_33_7Open && <motion.div key="overlay-div-mxjce5sw-33-7" data-id="overlay-div-mxjce5sw-33-7" variants={overlayDivMxjce5sw337Variants} layout={true} data-name="Overlay" data-overlay='{"type":"relative","triggerId":"div-mxjce5sw-33","side":"bottom","align":"center","offsetX":10,"offsetY":-1}' initial={{
                      opacity: 0,
                      y: 20
                    }} animate={{
                      opacity: 1,
                      y: 0
                    }} exit={{
                      opacity: 0,
                      y: 20
                    }} className="rv-style-1qhm3qf">
        
    <motion.div layout={true} data-id="div-mxjcm1nr-36" variants={divMxjcm1nr36Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="item" className="rv-style-sp7gdn">
        
    <NativeIcon data-id="NativeIcon-mxjco4im-39" layout={true} data-name="a-arrow-down" iconName="a-arrow-down" iconData="%3Cpath%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%20d%3D%22M13%2021h8M15%205l4%204m2.174-2.188a1%201%200%200%200-3.986-3.987L3.842%2016.174a2%202%200%200%200-.5.83l-1.321%204.352a.5.5%200%200%200%20.623.622l4.353-1.32a2%202%200%200%200%20.83-.497z%22%2F%3E" style={{
                          flex: '0 0 auto',
                          position: 'relative',
                          order: '0',
                          aspectRatio: '1.00000 / 1',
                          height: 'min-content',
                          width: 'var(--width-icon-md)'
                        }}></NativeIcon><motion.p layout={true} data-id="h3-mxjcm1nr-37" variants={h3Mxjcm1nr37Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Boas-vindas ao Okestre" className="rv-style-59j1k">
          Publicados
        </motion.p>
      </motion.div></motion.div>}</AnimatePresence>
  
    <motion.div layout={true} data-id="div-mxjbasts-2l" variants={divMxjbasts2lVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1j2vslg">
          <NativeIcon data-id="NativeIcon-mxjbasts-2m" layout={true} data-name="a-arrow-up" color="var(--color-text)" iconName="a-arrow-up" iconData="%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M12%208V4H8%22%2F%3E%3Crect%20width%3D%2216%22%20height%3D%2212%22%20x%3D%224%22%20y%3D%228%22%20rx%3D%222%22%2F%3E%3Cpath%20d%3D%22M2%2014h2m16%200h2m-7-1v2m-6-2v2%22%2F%3E%3C%2Fg%3E" style={{
                      flex: '0 0 auto',
                      position: 'relative',
                      order: '0',
                      transformBox: 'fill-box',
                      transformOrigin: '50% 50%',
                      height: 'min-content',
                      aspectRatio: '1.00000 / 1',
                      width: '16px'
                    }}></NativeIcon>
        </motion.div>
  </motion.div></motion.div>                  
    </motion.div>
      </motion.section>
  </motion.main>
      </motion.div>
      </motion.div>
    </LayoutGroup>;
}
export default withResponsiveProps(FlowAgent);
/* @revymeComponentLogic:%5B%7B%22id%22%3A%227b4dd23e-f031-4b84-b253-87cc67dc4199%22%2C%22sourceId%22%3A%22TabItem-mxm1p9nj-1%22%2C%22trigger%22%3A%22click%22%2C%22match%22%3A%22all%22%2C%22conditions%22%3A%5B%5D%2C%22actions%22%3A%5B%7B%22targetId%22%3A%22div-mxlboxj9-d%22%2C%22kind%22%3A%22show%22%2C%22value%22%3A%22%22%7D%2C%7B%22targetId%22%3A%22det-mxkygj74-4%22%2C%22kind%22%3A%22hide%22%2C%22value%22%3A%22%22%7D%5D%2C%22otherwise%22%3A%5B%5D%7D%2C%7B%22id%22%3A%2214770295-2ce0-4172-ac9a-4b6f5cf82568%22%2C%22sourceId%22%3A%22TabItem-mxl7qa5i-9%22%2C%22trigger%22%3A%22click%22%2C%22match%22%3A%22all%22%2C%22conditions%22%3A%5B%5D%2C%22actions%22%3A%5B%7B%22targetId%22%3A%22det-mxkygj74-4%22%2C%22kind%22%3A%22show%22%2C%22value%22%3A%22%22%7D%2C%7B%22targetId%22%3A%22div-mxlboxj9-d%22%2C%22kind%22%3A%22hide%22%2C%22value%22%3A%22%22%7D%5D%2C%22otherwise%22%3A%5B%5D%7D%5D */
// Typing controls visibility only. The original overlay owns layout and actions.
function __okTyping(find: (id: string) => Element | null, triggerId: string, overlayId: string, setOpen: (v: boolean) => void, config: {
  chars: string;
}) {
  const chars = new Set(Array.from(config.chars.replace(/\s/g, '')));
  if (!chars.size) return;
  let active: Element | null = null,
    frame = 0;
  const controller = new AbortController();
  const opts = {
    capture: true,
    signal: controller.signal
  };
  const toggle = (field: Element | null) => {
    active = field;
    cancelAnimationFrame(frame);
    // Allow controlled fields to commit their own change before rendering the parent.
    frame = requestAnimationFrame(() => setOpen(!!active));
  };
  const update = (event: Event) => {
    const el = event.target;
    if (!(el instanceof HTMLElement) || (event as InputEvent).isComposing) return;
    if (!find(triggerId)?.contains(el) || find(overlayId)?.contains(el)) return;
    let value: string;
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      if (el.disabled || el.readOnly || el instanceof HTMLInputElement && !['text', 'search', 'url', 'tel', 'email'].includes(el.type)) return;
      value = el.value;
    } else if (el.isContentEditable) value = el.textContent || '';else return;
    const matches = (text: string) => Array.from(text).some(c => chars.has(c));
    const inserted = (event as InputEvent).data;
    if (!matches(value)) {
      if (active) toggle(null);
    } else if (active !== el && (inserted == null || matches(inserted))) toggle(el);
  };
  document.addEventListener('input', update, opts);
  document.addEventListener('compositionend', update, opts);
  document.addEventListener('keydown', e => {
    if (active && e.key === 'Escape') toggle(null);
  }, opts);
  document.addEventListener('pointerdown', e => {
    if (active && e.target instanceof Node && !active.contains(e.target) && !find(overlayId)?.contains(e.target)) toggle(null);
  }, opts);
  document.addEventListener('reset', e => {
    if (active && e.target instanceof HTMLFormElement && e.target.contains(active)) toggle(null);
  }, opts);
  return () => {
    controller.abort();
    cancelAnimationFrame(frame);
  };
}
