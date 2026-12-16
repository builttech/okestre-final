// One visual label for native icon buttons. Their accessible name stays on the control.
(() => {
    const tip = document.createElement('div');
    tip.className = 'ok-tip';
    tip.setAttribute('role', 'tooltip');
    tip.setAttribute('aria-hidden', 'true');
    tip.hidden = true;
    document.body.append(tip);
    let anchor, timer;
    function hide() {
        clearTimeout(timer);
        anchor = null;
        tip.hidden = true;
    }
    function show(event) {
        const button = event.target.closest?.('[data-ok-tip][aria-label]');
        if (!button || button === anchor || event.pointerType === 'touch') return;
        if (event.type === 'focusin' && !button.matches(':focus-visible')) return;
        hide();
        anchor = button;
        timer = setTimeout(() => {
            if (!button.getClientRects().length || button.disabled) return hide();
            tip.textContent = button.getAttribute('aria-label');
            tip.hidden = false;
            const rect = button.getBoundingClientRect();
            const left = rect.right + 8 + tip.offsetWidth <= innerWidth ?
                rect.right + 8 : rect.left - tip.offsetWidth - 8;
            const top = rect.top + (rect.height - tip.offsetHeight) / 2;
            tip.style.left = Math.max(8, Math.min(left, innerWidth - tip.offsetWidth - 8)) + 'px';
            tip.style.top = Math.max(8, Math.min(top, innerHeight - tip.offsetHeight - 8)) + 'px';
        }, event.type === 'focusin' ? 0 : 380);
    }
    function leave(event) {
        if (anchor?.contains(event.target) && !anchor.contains(event.relatedTarget)) hide();
    }
    document.addEventListener('pointerover', show);
    document.addEventListener('focusin', show);
    document.addEventListener('pointerout', leave);
    document.addEventListener('focusout', leave);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', event => {
        if (['Escape','Enter',' '].includes(event.key)) hide();
    }, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
    document.addEventListener('scroll', hide, true);
})();
