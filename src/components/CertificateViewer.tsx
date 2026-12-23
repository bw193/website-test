import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Certificate } from '../data/certificates';
import { MAX_ZOOM, useDocumentZoom } from './useDocumentZoom';

interface ViewerProps {
  documents: Certificate[];
  index: number;
  onChange: (index: number | null) => void;
}

export default function CertificateViewer({ documents, index, onChange }: ViewerProps) {
  const { t } = useTranslation(undefined, { keyPrefix: 'home.certificates' });
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const cert = documents[index];
  const close = () => dialog.current?.close();
  const zoom = useDocumentZoom(step, close);

  function select(next: number) {
    zoom.reset();
    setFailed(false);
    onChange(next);
  }

  function step(delta: number) {
    select((index + delta + documents.length) % documents.length);
  }

  useEffect(() => {
    dialog.current?.showModal();
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = previous; };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="cert-viewer"
      aria-label={`${cert.code}, ${t(`items.${cert.key}`)}`}
      onClose={() => onChange(null)}
      onKeyDown={zoom.onKeyDown}
      onClick={event => { if (event.target === event.currentTarget) close(); }}
    >
      <header className="cert-toolbar">
        <div className="cert-identity" aria-live="polite" aria-atomic="true">
          <strong>{cert.code}</strong>
          <span>{t(`items.${cert.key}`)}</span>
          <span className="cert-count">{index + 1} / {documents.length}</span>
        </div>
        <div className="cert-tools">
          <button type="button" title={t('zoomOut')} aria-label={t('zoomOut')} onClick={zoom.zoomOut} disabled={zoom.scale <= 1}>
            <Minus aria-hidden="true" size={17} />
          </button>
          <button type="button" className="cert-reset" onClick={zoom.reset} title={t('zoomFit')} aria-label={`${t('zoomFit')}, ${Math.round(zoom.scale * 100)}%`}>
            {Math.round(zoom.scale * 100)}%
          </button>
          <button type="button" title={t('zoomIn')} aria-label={t('zoomIn')} onClick={zoom.zoomIn} disabled={failed || zoom.scale >= MAX_ZOOM}>
            <Plus aria-hidden="true" size={17} />
          </button>
        </div>
        <button type="button" className="cert-close" title={t('viewerClose')} aria-label={t('viewerClose')} onClick={close}>
          <X aria-hidden="true" size={21} />
        </button>
      </header>
      <button type="button" className="cert-prev" aria-label={t('viewerPrev')} onClick={() => step(-1)}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <div ref={zoom.stage} {...(!failed && zoom.stageProps)} className="cert-stage" data-zoomed={zoom.scale > 1 || undefined}>
        {failed ? (
          <div className="cert-error" role="status">
            <p>{t('unavailable')}</p>
            <button type="button" onClick={() => setFailed(false)}><RotateCcw size={16} aria-hidden="true" />{t('retry')}</button>
          </div>
        ) : (
          <img
            key={cert.key}
            ref={zoom.paper}
            className="cert-viewer-sheet"
            src={cert.url}
            alt={`${cert.code} — ${t(`items.${cert.key}`)}`}
            width={cert.w}
            height={cert.h}
            draggable={false}
            style={{ backgroundImage: `url("${cert.thumbnail}")`, transform: zoom.transform }}
            onError={() => { zoom.reset(); setFailed(true); }}
          />
        )}
      </div>
      <button type="button" className="cert-next" aria-label={t('viewerNext')} onClick={() => step(1)}>
        <ChevronRight aria-hidden="true" />
      </button>
      <div className="cert-strip" role="group" aria-label={t('viewDocument')}>
        {documents.map((item, i) => (
          <button
            type="button"
            key={item.key}
            aria-pressed={index === i}
            aria-label={`${item.code}, ${t(`items.${item.key}`)}`}
            onClick={() => select(i)}
          >
            <img src={item.thumbnail} alt="" />
            <span>{item.code}</span>
          </button>
        ))}
      </div>
    </dialog>
  );
}
