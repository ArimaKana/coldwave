// Minimalist modern overlay for the v0.5.2 update showcase:
// uniform large-type bottom-left frosted-glass caption pills (unobstructive & legible),
// crisp cursor with click ripple, and a restrained minimalist end card with open-source note.
(() => {
  const SERIF = '"Songti SC", "Noto Serif SC", "Source Han Serif SC", "STZhongsong", "STSong", serif'
  const SANS = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
  const css = `
    #tr-overlay { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden; }
    #tr-overlay * { box-sizing: border-box; }
    .tr-layer { position: absolute; inset: 0; }
    .tr-cover { background: #04080f; opacity: 0; }
    .tr-flash { background: #f4f8ff; opacity: 0; mix-blend-mode: screen; }
    .tr-vignette { opacity: 0; background: radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 56%, rgba(3,7,14,.42) 100%); }
    .tr-caption { position: absolute; color: #f6faff; opacity: 0; will-change: transform, opacity, filter; }

    /* Uniform bottom-left frosted-glass factual pill with bold, mobile-legible typography */
    .tr-caption.pill {
      display: inline-flex; flex-direction: column; gap: 6px;
      padding: 14px 26px 15px 22px;
      border-radius: 18px;
      border: 1px solid rgba(255, 255, 255, .16);
      background: rgba(9, 17, 27, .84);
      backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
      box-shadow: 0 16px 42px rgba(0, 0, 0, .48), inset 0 1px 0 rgba(255, 255, 255, .10);
      max-width: 1180px;
    }
    .tr-caption.pill-bl { left: 44px; bottom: 32px; }
    .tr-caption.pill-bl-shelf { left: 176px; bottom: 26px; }
    .tr-caption.pill-bl-raid { left: 40px; bottom: 166px; }
    .tr-caption.pill .row { display: flex; align-items: center; gap: 15px; }
    .tr-caption.pill .tag {
      display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0;
      padding: 6px 13px 6px 10px; border-radius: 999px;
      background: rgba(255, 255, 255, .08);
      font: 600 18px/1 ${SANS}; letter-spacing: .10em; color: var(--accent);
    }
    .tr-caption.pill .dot {
      width: 9px; height: 9px; border-radius: 50%; background: var(--accent);
      box-shadow: 0 0 10px var(--accent);
    }
    .tr-caption.pill .title {
      font: 700 36px/1.24 ${SANS}; letter-spacing: .04em; color: #f8fbff;
      white-space: nowrap;
    }
    .tr-caption.pill .sub {
      font: 400 22px/1.38 ${SANS}; letter-spacing: .04em; color: rgba(218, 234, 248, .86);
      padding-left: 2px;
      white-space: nowrap;
    }

    /* Clean minimalist end card */
    .tr-caption.outro {
      left: 0; right: 0; top: 50%; text-align: center;
      text-shadow: 0 6px 32px rgba(0, 0, 0, .58);
    }
    .tr-caption.outro .title {
      font: 700 88px/1.15 ${SERIF}; letter-spacing: .16em; padding-left: .16em; color: #f5f9ff;
    }
    .tr-caption.outro .version-badge {
      display: inline-block; margin-top: 26px; padding: 8px 24px;
      border-radius: 999px; border: 1px solid rgba(255, 255, 255, .24);
      background: rgba(9, 17, 27, .66);
      font: 500 24px/1 ${SANS}; letter-spacing: .24em; padding-left: calc(24px + .24em);
      color: var(--accent);
    }
    .tr-caption.outro .note {
      margin-top: 22px;
      font: 600 28px/1.3 ${SANS}; letter-spacing: .28em; padding-left: .28em;
      color: #f4f9ff;
      text-shadow: 0 3px 16px rgba(0, 0, 0, .95), 0 0 28px rgba(0, 0, 0, .82);
    }

    .tr-cursor { position: absolute; left: 0; top: 0; width: 34px; height: 34px; opacity: 0; filter: drop-shadow(0 3px 6px rgba(0,0,0,.45)); transform-origin: 3px 3px; }
    .tr-ripple { position: absolute; width: 64px; height: 64px; margin: -32px 0 0 -32px; border-radius: 50%; border: 3px solid rgba(255,255,255,.9); box-shadow: 0 0 18px rgba(160,215,255,.8); opacity: 0; }
  `
  const cursorSvg = '<svg viewBox="0 0 34 34" width="34" height="34"><path d="M4 3 L4 27 L10.5 21 L15 31 L19.5 29 L15 19.5 L24 19.5 Z" fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round"/></svg>'
  let root, nodes = {}, captions = [], spec = {}
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const ease = t => 1 - Math.pow(1 - clamp(t), 3)
  const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t) }

  function mount() {
    if (root) return
    const style = document.createElement('style')
    style.textContent = css
    document.head.appendChild(style)
    root = document.createElement('div')
    root.id = 'tr-overlay'
    root.innerHTML = '<div class="tr-layer tr-vignette"></div><div class="tr-layer tr-cover"></div><div class="tr-layer tr-flash"></div>'
      + '<div class="tr-layer tr-captions"></div><div class="tr-ripple"></div><div class="tr-cursor">' + cursorSvg + '</div>'
    document.body.appendChild(root)
    for (const name of ['vignette', 'captions', 'ripple', 'cursor', 'cover', 'flash']) nodes[name] = root.querySelector('.tr-' + name)
    // Caption sizes are authored for a 1920px wide frame.
    nodes.captions.style.zoom = String(innerWidth / 1920)
  }

  function track(keys, t, fallback = 0) {
    if (!keys || !keys.length) return fallback
    if (t <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1] = keys[i], [t0, v0] = keys[i - 1]
      if (t <= t1) return v0 + (v1 - v0) * smooth((t - t0) / Math.max(1e-6, t1 - t0))
    }
    return keys[keys.length - 1][1]
  }

  function setShot(next) {
    mount()
    spec = next || {}
    nodes.captions.innerHTML = ''
    captions = (spec.captions || []).map(c => {
      const el = document.createElement('div')
      const layout = c.layout || 'pill-bl'
      const isPill = layout.startsWith('pill')
      el.className = 'tr-caption ' + (isPill ? `pill ${layout}` : layout)
      el.style.setProperty('--accent', c.accent || '#8fd6ff')
      if (c.dy) el.style.top = `calc(50% + ${c.dy}px)`
      if (isPill) {
        const tagHtml = c.tag ? `<span class="tag"><i class="dot"></i>${c.tag}</span>` : ''
        const titleHtml = c.title ? `<span class="title">${c.title}</span>` : ''
        const subHtml = c.sub ? `<div class="sub">${c.sub}</div>` : ''
        el.innerHTML = `<div class="row">${tagHtml}${titleHtml}</div>${subHtml}`
      } else {
        el.innerHTML = (c.title ? `<div class="title">${c.title}</div>` : '')
          + (c.version ? `<div class="version-badge">${c.version}</div>` : '')
          + (c.note ? `<div class="note">${c.note}</div>` : '')
      }
      nodes.captions.appendChild(el)
      return { ...c, layout, el }
    })
  }

  function render(t, cursor) {
    mount()
    nodes.cover.style.opacity = track(spec.cover, t, 0)
    nodes.flash.style.opacity = track(spec.flash, t, 0)
    nodes.vignette.style.opacity = track(spec.vignette, t, 0)
    for (const c of captions) {
      const fadeIn = c.fadeIn ?? .42, fadeOut = c.fadeOut ?? .32
      const a = ease((t - c.in) / fadeIn), b = c.out == null ? 1 : 1 - smooth((t - (c.out - fadeOut)) / fadeOut)
      const o = clamp(Math.min(a, b))
      const rise = (1 - a) * (c.rise ?? 14)
      const blur = (1 - a) * (c.blur ?? 6) + (1 - b) * 4
      const baseY = c.layout === 'outro' ? 'translateY(-50%) ' : ''
      c.el.style.opacity = o
      c.el.style.filter = blur > .05 ? `blur(${blur.toFixed(2)}px)` : 'none'
      c.el.style.transform = `${baseY}translateY(${rise.toFixed(2)}px)`
    }
    if (cursor && cursor.visible) {
      nodes.cursor.style.opacity = cursor.opacity ?? 1
      nodes.cursor.style.transform = `translate(${(cursor.x - 3).toFixed(2)}px, ${(cursor.y - 3).toFixed(2)}px) scale(${cursor.pressed ? .86 : 1})`
      const r = cursor.ripple
      if (r != null && r >= 0 && r < .6) {
        nodes.ripple.style.left = cursor.rippleX + 'px'
        nodes.ripple.style.top = cursor.rippleY + 'px'
        nodes.ripple.style.opacity = (1 - r / .6) * .9
        nodes.ripple.style.transform = `scale(${(.25 + ease(r / .6) * 1.1).toFixed(3)})`
      } else nodes.ripple.style.opacity = 0
    } else { nodes.cursor.style.opacity = 0; nodes.ripple.style.opacity = 0 }
  }

  window.__trailer = { setShot, render }
})()
