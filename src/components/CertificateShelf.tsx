import { useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Maximize2, ZoomIn } from 'lucide-react';
import { PRODUCT_CERTIFICATES, SUPPLIER_DOCUMENTS, type Certificate } from '../data/certificates';
import { usePointerVars } from '../hooks/usePointerVars';
import CertificateViewer from './CertificateViewer';
import './CertificateShelf.css';

function Sheet({ cert, audit, onOpen }: { cert: Certificate; audit: boolean; onOpen: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);
  usePointerVars(ref);
  const description = t(`home.certificates.items.${cert.key}`);

  return (
    <button
      ref={ref}
      className="cert-sheet"
      type="button"
      aria-haspopup="dialog"
      aria-label={`${cert.code}, ${description}`}
      onClick={onOpen}
    >
      <span className="cert-mount">
        <span className="cert-frame">
          <span className="cert-mat">
            <img
              src={cert.thumbnail}
              alt={`${cert.code} — ${description}`}
              width={cert.w}
              height={cert.h}
              loading="lazy"
              decoding="async"
            />
          </span>
          {!audit && <span className="cert-zoom" aria-hidden="true"><ZoomIn size={17} /></span>}
        </span>
      </span>
      <span className="cert-caption">
        <span className="cert-code">{cert.code}</span>
        <span className="cert-description">{description}</span>
      </span>
      {audit && <span className="cert-expand" aria-hidden="true"><Maximize2 size={16} /></span>}
    </button>
  );
}

export default function CertificateShelf({ group = 'products' }: { group?: 'products' | 'audits' }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const audit = group === 'audits';
  const documents = audit ? SUPPLIER_DOCUMENTS : PRODUCT_CERTIFICATES;
  return (
    <>
      <ul
        aria-label={t(audit ? 'home.certificates.auditsTitle' : 'home.certificates.title')}
        className={audit ? 'cert-audits' : 'cert-wall'}
      >
        {documents.map((cert, i) => (
          <li key={cert.key} style={{ '--i': i } as CSSProperties}>
            <Sheet cert={cert} audit={audit} onOpen={() => setOpen(i)} />
          </li>
        ))}
      </ul>
      {open !== null && <CertificateViewer documents={documents} index={open} onChange={setOpen} />}
    </>
  );
}
