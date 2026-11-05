'use client';
import { useEffect, useRef, useState } from 'react';
import s from './docs.module.css';
export function CopyDocLink() {
  const [status, setStatus] = useState(''), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <span className={s.copyWrap}><button type="button" className={s.copyButton} onClick={async () => {
    try { await navigator.clipboard.writeText(window.location.href); setStatus('Link copied'); } catch { setStatus('Copy the address from your browser.'); }
    if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setStatus(''), 3000);
  }}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></svg>Copy link</button><span role="status" className={s.copyStatus}>{status}</span></span>;
}
