'use client';

import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { withResponsiveProps } from '@revyme/runtime';
import NativeIcon from '@/components/NativeIcon';
import Tab from '@/components/Tab';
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
const contextSidebarVariants = {
  default: {}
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
const contextProjectsVariants = {
  default: {
    color: 'var(--color-secondary)'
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
      let timer;
      const contains = (el, target) => !!el && target instanceof Node && el.contains(target);
      const inTrigger = target => contains(trigger(), target) && !contains(surface(), target);
      const inSurface = target => contains(surface(), target);
      const inside = target => inTrigger(target) || inSurface(target);
      const cancel = () => {
        clearTimeout(timer);
      };
      const closeSoon = () => {
        cancel();
        timer = setTimeout(() => setOverlayFrameMxj6wxs1J_2Open(false), 220);
      };
      const onClick = e => {
        if (config.trigger !== 'click' || !inTrigger(e.target) || typeof e.button === 'number' && e.button !== 0) return;
        if (e.target instanceof Element && e.target.closest(':disabled,[aria-disabled="true"]')) return;
        cancel();
        setOverlayFrameMxj6wxs1J_2Open(!overlayFrameMxj6wxs1J_2Open);
      };
      const onOver = e => {
        if (config.trigger !== 'hover' || !inside(e.target)) return;
        cancel();
        if (!overlayFrameMxj6wxs1J_2Open && inTrigger(e.target)) setOverlayFrameMxj6wxs1J_2Open(true);
      };
      const onOut = e => {
        if (config.trigger === 'hover' && inside(e.target) && !inside(e.relatedTarget)) closeSoon();
      };
      const onKey = e => {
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
    }}>
          
  
        <motion.div layout={true} data-id="frame-mx58xoa7-6" variants={frameMx58xoa76Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" className="rv-style-1tidqce">
    <motion.aside layout={true} data-id="context-sidebar" variants={contextSidebarVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Menu contextual" key="context-sidebar" className="rv-style-10dsp1j"><motion.span layout={true} data-id="context-projects" variants={contextProjectsVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Projetos" className="rv-style-l238t1">Configuração</motion.span>
            
        
                                        
        
    <Tab data-id="Tab-mxjx60nh-8" layout={true} data-name="Tab" style={{
            position: 'relative',
            flex: '0 0 auto',
            order: '1',
            height: '30px',
            width: 'fit-content'
          }} repetidor={[{
            iconData: "%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cellipse%20cx%3D%2212%22%20cy%3D%225%22%20rx%3D%229%22%20ry%3D%223%22%2F%3E%3Cpath%20d%3D%22M3%205v14a9%203%200%200%200%2018%200V5%22%2F%3E%3Cpath%20d%3D%22M3%2012a9%203%200%200%200%2018%200%22%2F%3E%3C%2Fg%3E",
            content: "Todos",
            content1: "2",
            hide: true,
            __itemKey: "ee4cfe8f-31f3-4de5-8506-48fc956dfb57",
            __variant: "variant-1"
          }, {
            iconData: "%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cellipse%20cx%3D%2212%22%20cy%3D%225%22%20rx%3D%229%22%20ry%3D%223%22%2F%3E%3Cpath%20d%3D%22M3%205v14a9%203%200%200%200%2018%200V5%22%2F%3E%3Cpath%20d%3D%22M3%2012a9%203%200%200%200%2018%200%22%2F%3E%3C%2Fg%3E",
            content: "Todos",
            content1: "2",
            hide: true,
            __itemKey: "d558a90d-0747-4547-a224-c74887ed5dd5",
            __variant: "default"
          }]}></Tab><motion.div layout={true} data-id="div-mxjrlpjl-29" data-name="Painel de modelos" className="rv-style-f3qk4v">
        <motion.div layout={true} data-id="div-mxjrlpjl-2a" data-name="Campo de pesquisa" className="rv-style-15n5iq4">
          <motion.span layout={true} data-id="span-mxjrlpjl-2b" data-name="Ícone de pesquisa" aria-hidden="true" className="rv-style-vzzyzr">
            ⌕
          </motion.span>
          <motion.input layout={true} data-id="input-mxjrlpjl-2c" data-name="Pesquisar modelo" type="search" placeholder="Pesquisar modelo" aria-label="Pesquisar modelo" autoComplete="off" className="rv-style-1mp8xiw"></motion.input>
        </motion.div>
        <motion.div layout={true} data-id="div-mxjrlpjl-2d" data-name="Grupos de provedores" className="rv-style-gn04wn">
          <motion.div layout={true} data-id="div-mxjrlpjl-2e" data-name="Provedor · OpenAI" className="rv-style-fy3jda">
            <motion.div layout={true} data-id="div-mxjrlpjl-2f" data-name="Cabeçalho do provedor" className="rv-style-uhllg">
              <motion.div layout={true} data-id="div-mxjrlpjl-2g" data-name="Frame" className="rv-style-vsi8lj">
                <motion.span layout={true} data-id="span-mxjrlpjl-2h" data-name="OpenAI" className="rv-style-14o52dv">
                  OpenAI ▾
                </motion.span>
                <motion.svg layout={true} data-id="svg-mxjrlpjl-2i" data-name="svg" viewBox="0 0 48 47.57" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" className="rv-style-484yi0">
                  <motion.path layout={true} data-id="path-mxjrlpjl-2j" data-name="path" d="M 18.41 17.316 v -4.52 c 0 -0.38 0.144 -0.666 0.476 -0.856 l 9.086 -5.232 c 1.238 -0.714 2.712 -1.046 4.234 -1.046 c 5.708 0 9.324 4.424 9.324 9.132 c 0 0.334 0 0.714 -0.048 1.094 l -9.42 -5.518 a 1.6 1.6 0 0 0 -1.712 0 z m 21.218 17.6 V 24.12 c 0 -0.666 -0.286 -1.14 -0.858 -1.474 l -11.94 -6.946 l 3.9 -2.236 a 0.86 0.86 0 0 1 0.952 0 l 9.086 5.234 c 2.618 1.52 4.378 4.756 4.378 7.896 c 0 3.616 -2.14 6.946 -5.52 8.326 z M 15.604 25.406 l -3.9 -2.284 a 0.9 0.9 0 0 1 -0.478 -0.856 V 11.798 c 0 -5.09 3.9 -8.944 9.182 -8.944 c 2 0 3.854 0.666 5.424 1.856 L 16.46 10.134 c -0.57 0.332 -0.856 0.808 -0.856 1.474 z M 24 30.256 l -5.59 -3.14 v -6.66 L 24 17.316 l 5.59 3.14 v 6.66 z m 3.592 14.46 c -2 0 -3.854 -0.664 -5.424 -1.854 l 9.372 -5.424 c 0.57 -0.332 0.856 -0.808 0.856 -1.474 v -13.796 l 3.948 2.284 c 0.334 0.19 0.476 0.476 0.476 0.856 v 10.466 c 0 5.09 -3.948 8.944 -9.228 8.944 z m -11.274 -10.606 l -9.088 -5.234 c -2.616 -1.522 -4.376 -4.756 -4.376 -7.896 A 8.96 8.96 0 0 1 8.42 12.654 v 10.846 c 0 0.666 0.286 1.142 0.856 1.476 l 11.894 6.898 l -3.9 2.236 a 0.86 0.86 0 0 1 -0.952 0 m -0.524 7.8 c -5.376 0 -9.324 -4.042 -9.324 -9.038 c 0 -0.38 0.048 -0.76 0.094 -1.14 l 9.372 5.42 a 1.58 1.58 0 0 0 1.712 0 l 11.94 -6.896 v 4.52 c 0 0.38 -0.14 0.666 -0.474 0.856 l -9.086 5.232 c -1.238 0.714 -2.712 1.046 -4.234 1.046 m 11.798 5.66 a 11.9 11.9 0 0 0 11.654 -9.512 C 44.574 36.678 48 31.68 48 26.592 c 0 -3.33 -1.426 -6.564 -3.996 -8.896 c 0.238 -1 0.38 -1.998 0.38 -2.996 c 0 -6.802 -5.518 -11.894 -11.892 -11.894 a 11.4 11.4 0 0 0 -3.76 0.62 A 11.92 11.92 0 0 0 20.41 0 a 11.9 11.9 0 0 0 -11.654 9.514 C 3.426 10.894 0 15.89 0 20.98 c 0 3.332 1.426 6.566 3.996 8.896 c -0.238 1 -0.38 2 -0.38 2.998 c 0 6.802 5.518 11.892 11.892 11.892 c 1.284 0 2.52 -0.19 3.76 -0.618 a 11.92 11.92 0 0 0 8.324 3.426 z" fill="#64748B" fill-rule="evenodd"></motion.path>
                </motion.svg>
              </motion.div>
              <motion.span layout={true} data-id="span-mxjrlpjl-2k" data-name="AI credits" className="rv-style-1ad1l9b">
                ◉ AI credits ▾
              </motion.span>
            </motion.div>
            <motion.button layout={true} data-id="button-mxjrlpjl-2l" data-name="gpt-6-luna" type="button" className="rv-style-1anthwb">
              <motion.div layout={true} data-id="div-mxjrlpjl-2m" data-name="Frame" className="rv-style-1q65u68"></motion.div>
              <motion.p layout={true} data-id="p-mxjrlpjl-2n" data-name="Nome do modelo" className="rv-style-b0j1x1">
                gpt-6-luna
              </motion.p>
              <motion.span layout={true} data-id="span-mxjrlpjl-2o" data-name="Indicador do catálogo" aria-hidden="true" className="rv-style-1jszgu0">
                ♢
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-2p" data-name="Selecionado" aria-hidden="true" className="rv-style-bd7wif">
                ✓
              </motion.span>
            </motion.button>
            <motion.button layout={true} data-id="button-mxjrlpjl-2q" data-name="gpt-5.6-luna" type="button" className="rv-style-18e99h5">
              <motion.span layout={true} data-id="span-mxjrlpjl-2r" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                ◉
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-2s" data-name="Nome do modelo" className="rv-style-di290x">
                gpt-5.6-luna
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-2t" data-name="Indicador do catálogo" aria-hidden="true" className="rv-style-m8s74">
                ♢
              </motion.span>
            </motion.button>
          </motion.div>
          <motion.div layout={true} data-id="div-mxjrlpjl-2u" data-name="Provedor · Gemini" className="rv-style-1cloed9">
            <motion.div layout={true} data-id="div-mxjrlpjl-2v" data-name="Cabeçalho do provedor" className="rv-style-uhllg">
              <motion.span layout={true} data-id="span-mxjrlpjl-2w" data-name="Gemini" className="rv-style-184ylrq">
                Gemini ▾
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-2x" data-name="AI credits" className="rv-style-1ad1l9b">
                ◉ AI credits ▾
              </motion.span>
            </motion.div>
            <motion.button layout={true} data-id="button-mxjrlpjl-2y" data-name="Gemini 3.5 Flash" type="button" className="rv-style-1azzl9w">
              <motion.span layout={true} data-id="span-mxjrlpjl-2z" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                ✦
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-30" data-name="Nome do modelo" className="rv-style-di290x">
                Gemini 3.5 Flash
              </motion.span>
            </motion.button>
            <motion.button layout={true} data-id="button-mxjrlpjl-31" data-name="Gemini 3 Flash Preview" type="button" className="rv-style-18e99h5">
              <motion.span layout={true} data-id="span-mxjrlpjl-32" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                ✦
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-33" data-name="Nome do modelo" className="rv-style-di290x">
                Gemini 3 Flash Preview
              </motion.span>
            </motion.button>
          </motion.div>
          <motion.div layout={true} data-id="div-mxjrlpjl-34" data-name="Provedor · Tongyi" className="rv-style-1qxnghk">
            <motion.div layout={true} data-id="div-mxjrlpjl-35" data-name="Cabeçalho do provedor" className="rv-style-uhllg">
              <motion.span layout={true} data-id="span-mxjrlpjl-36" data-name="Tongyi" className="rv-style-184ylrq">
                Tongyi ▾
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-37" data-name="AI credits" className="rv-style-1ad1l9b">
                ◉ AI credits ▾
              </motion.span>
            </motion.div>
            <motion.button layout={true} data-id="button-mxjrlpjl-38" data-name="qwen3.7-max" type="button" className="rv-style-1azzl9w">
              <motion.span layout={true} data-id="span-mxjrlpjl-39" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                ✿
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-3a" data-name="Nome do modelo" className="rv-style-di290x">
                qwen3.7-max
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-3b" data-name="Indicador do catálogo" aria-hidden="true" className="rv-style-m8s74">
                ♢
              </motion.span>
            </motion.button>
            <motion.button layout={true} data-id="button-mxjrlpjl-3c" data-name="qwen3.7-plus" type="button" className="rv-style-18e99h5">
              <motion.span layout={true} data-id="span-mxjrlpjl-3d" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                ✿
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-3e" data-name="Nome do modelo" className="rv-style-di290x">
                qwen3.7-plus
              </motion.span>
            </motion.button>
            <motion.button layout={true} data-id="button-mxjrlpjl-3f" data-name="qwen3.6-plus" type="button" className="rv-style-1gas5yi">
              <motion.span layout={true} data-id="span-mxjrlpjl-3g" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                ✿
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-3h" data-name="Nome do modelo" className="rv-style-di290x">
                qwen3.6-plus
              </motion.span>
            </motion.button>
            <motion.button layout={true} data-id="button-mxjrlpjl-3i" data-name="qwen3.6-flash" type="button" className="rv-style-ac2zcf">
              <motion.span layout={true} data-id="span-mxjrlpjl-3j" data-name="Símbolo do provedor" aria-hidden="true" className="rv-style-1dswv4k">
                ✿
              </motion.span>
              <motion.span layout={true} data-id="span-mxjrlpjl-3k" data-name="Nome do modelo" className="rv-style-di290x">
                qwen3.6-flash
              </motion.span>
            </motion.button>
          </motion.div>
        </motion.div>
        <motion.button layout={true} data-id="button-mxjrlpjl-3l" data-name="Mostrar modelos incompatíveis" type="button" className="rv-style-yr15zs">
          Mostrar modelos incompatíveis
        </motion.button>
        <motion.div layout={true} data-id="div-mxjrlpjl-3m" data-name="Do Marketplace" className="rv-style-1mseldn">
          <motion.span layout={true} data-id="span-mxjrlpjl-3n" data-name="Título Marketplace" className="rv-style-l4kwiv">
            Do Marketplace
          </motion.span>
          <motion.button layout={true} data-id="button-mxjrlpjl-3o" data-name="DeepSeek" type="button" className="rv-style-1azzl9w">
            <motion.span layout={true} data-id="span-mxjrlpjl-3p" data-name="Símbolo · Marketplace" aria-hidden="true" className="rv-style-1dswv4k">
              ◈
            </motion.span>
            <motion.span layout={true} data-id="span-mxjrlpjl-3q" data-name="Nome do modelo" className="rv-style-1ad1l9b">
              DeepSeek
            </motion.span>
          </motion.button>
          <motion.a layout={true} data-id="a-mxjrlpjl-3r" data-name="Descubra mais no Marketplace" className="rv-style-sjmnk3">
            Descubra mais no Marketplace ↗
          </motion.a>
        </motion.div>
        <motion.button layout={true} data-id="button-mxjrlpjl-3s" data-name="Configurações do provedor de modelo" type="button" className="rv-style-u2iv8o">
          <motion.span layout={true} data-id="span-mxjrlpjl-3t" data-name="Ícone de ajustes" aria-hidden="true" className="rv-style-vzzyzr">
            ☷
          </motion.span>
          <motion.span layout={true} data-id="span-mxjrlpjl-3u" data-name="Texto · Configurações do provedor" className="rv-style-1e3benu">
            Configurações do provedor de modelo
          </motion.span>
        </motion.button>
        <motion.div layout={true} data-id="div-mxjrlpjl-3v" data-name="Estado · Carregando" role="status" className="rv-style-1lfy8p">
          Carregando modelos…
        </motion.div>
        <motion.div layout={true} data-id="div-mxjrlpjl-3w" data-name="Estado · Sem modelos" role="status" className="rv-style-vhio1u">
          Nenhum modelo disponível
        </motion.div>
      </motion.div>
    </motion.aside>
          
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
        
    
    
    <Tab data-id="frame-mxjvs299-2" layout={true} data-name="tab" style={{
                position: 'relative',
                order: '0',
                flex: '0 0 auto',
                height: '32px',
                width: 'fit-content'
              }} repetidor={[{
                iconData: "%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M13.997%204a2%202%200%200%201%201.76%201.05l.486.9A2%202%200%200%200%2018.003%207H20a2%202%200%200%201%202%202v9a2%202%200%200%201-2%202H4a2%202%200%200%201-2-2V9a2%202%200%200%201%202-2h1.997a2%202%200%200%200%201.759-1.048l.489-.904A2%202%200%200%201%2010.004%204z%22%2F%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2213%22%20r%3D%223%22%2F%3E%3C%2Fg%3E",
                content: "Todos",
                content1: "6",
                hide: false,
                __itemKey: "ee4cfe8f-31f3-4de5-8506-48fc956dfb57",
                __variant: "default"
              }, {
                iconData: "%3Cg%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%222%22%3E%3Cellipse%20cx%3D%2212%22%20cy%3D%225%22%20rx%3D%229%22%20ry%3D%223%22%2F%3E%3Cpath%20d%3D%22M3%205v14a9%203%200%200%200%2018%200V5%22%2F%3E%3Cpath%20d%3D%22M3%2012a9%203%200%200%200%2018%200%22%2F%3E%3C%2Fg%3E",
                content: "Publicados",
                content1: "2",
                hide: false,
                __itemKey: "8cd19cc7-e6b0-4249-9c72-b068e098877f",
                __variant: "variant-1"
              }]} /><motion.div layout={true} data-id="frame-mxj6wxs1-j" variants={frameMxj6wxs1JVariants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="button" data-overlay-trigger='{"targetId":"overlay-frame-mxj6wxs1-j-2","trigger":"click","dismiss":"outside"}' className="rv-style-15bulh3">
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
    <motion.div layout={true} data-id="div-mxjce5sw-33" variants={divMxjce5sw33Variants} initial={['default', initialVariant]} animate={['default', initialVariant]} data-name="Frame" data-overlay-trigger='{"targetId":"overlay-div-mxjce5sw-33-7","trigger":"click","dismiss":"outside"}' onClick={() => setOverlayDivMxjce5sw_33_7Open(!overlayDivMxjce5sw_33_7Open)} className="rv-style-17e2g4d">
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
