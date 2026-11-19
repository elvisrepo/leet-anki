'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import s from './section-tabs.module.css';
/** Navigation links and view buttons share a strip that can scroll or wrap. */
export function SectionTabs({ label, activeKey, children, variant = 'panel', wrap = false }: { label: string; activeKey: string; children: ReactNode; variant?: 'panel' | 'underline'; wrap?: boolean }) {
  const strip = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    if (wrap) return;
    const node = strip.current; if (!node) return;
    let frame = 0;
    const measure = () => { const next = { left: node.scrollLeft > 1, right: node.scrollLeft + node.clientWidth < node.scrollWidth - 1 }; setEdges(before => before.left === next.left && before.right === next.right ? before : next); };
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const align = () => {
      const selected = node.querySelector<HTMLElement>('[aria-current=page], [aria-pressed=true]');
      if (selected) { const item = selected.getBoundingClientRect(), bounds = node.getBoundingClientRect(); if (item.left < bounds.left) node.scrollLeft -= bounds.left - item.left; else if (item.right > bounds.right) node.scrollLeft += item.right - bounds.right; }
      measure();
    };
    const initial = requestAnimationFrame(align);
    const observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(align); }); observer.observe(node); for (const child of node.children) observer.observe(child);
    node.addEventListener('scroll', update, { passive: true });
    return () => { cancelAnimationFrame(initial); cancelAnimationFrame(frame); observer.disconnect(); node.removeEventListener('scroll', update); };
  }, [activeKey, wrap]);
  return <div className={`${s.root} ${variant === 'underline' ? s.underline : ''}`} data-section-tabs>
    <nav ref={strip} aria-label={label} className={wrap ? `${s.strip} ${s.wrap}` : s.strip}>{children}</nav>
    {!wrap && edges.left && <span aria-hidden="true" className={s.left} />}{!wrap && edges.right && <span aria-hidden="true" className={s.right} />}
  </div>;
}
