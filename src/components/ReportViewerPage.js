import React, { useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { BASE_URL } from '../services/api';

const ReportViewerPage = ({ mode = 'report' }) => {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const isInvoice = mode === 'invoice';

  const resolvedPdfUrl = useMemo(() => {
    const directUrl = searchParams.get('url');
    if (directUrl) return directUrl;

    if (isInvoice) {
      const orderId = params.orderId || params['*'] || searchParams.get('orderId') || '';
      if (!orderId) return '';
      return `${BASE_URL}/api/orders/${encodeURIComponent(orderId)}/invoice?inline=true`;
    }

    const wildcardPath = params['*'] || searchParams.get('file') || '';
    if (!wildcardPath) return '';

    if (wildcardPath.startsWith('http://') || wildcardPath.startsWith('https://')) {
      return wildcardPath;
    }

    const cleanRel = wildcardPath.replace(/^\/+/, '').replace(/^uploads\//, '');
    return `${BASE_URL}/uploads/${cleanRel}`;
  }, [params, searchParams, isInvoice]);

  const downloadUrl = useMemo(() => {
    if (!resolvedPdfUrl) return '';
    if (isInvoice && resolvedPdfUrl.includes('inline=true')) {
      return resolvedPdfUrl.replace('inline=true', 'inline=false');
    }
    return resolvedPdfUrl;
  }, [resolvedPdfUrl, isInvoice]);

  const filename = useMemo(() => {
    if (isInvoice) {
      const orderId = params.orderId || searchParams.get('orderId');
      return orderId ? `Invoice_HC-${orderId}.pdf` : 'Diagnostic_Invoice.pdf';
    }
    if (!resolvedPdfUrl) return 'Diagnostic_Report.pdf';
    const part = resolvedPdfUrl.split('/').pop()?.split('?')[0];
    return part || 'Diagnostic_Report.pdf';
  }, [resolvedPdfUrl, isInvoice, params.orderId, searchParams]);

  return (
    <div style={{ maxWidth: '1050px', margin: '2rem auto', padding: '0 1rem 3rem' }}>
      <div
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '1.25rem 1.5rem',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            color: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(16, 185, 129, 0.18)', color: '#34d399', padding: '4px 10px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700, marginBottom: '6px' }}>
              {isInvoice ? '✓ NationalsLab Official Diagnostic Invoice' : '✓ NationalsLab Official Diagnostic Report'}
            </div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>{filename}</h2>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {resolvedPdfUrl && (
              <>
                <a
                  href={downloadUrl}
                  download={filename}
                  style={{
                    background: '#10b981',
                    color: '#ffffff',
                    padding: '0.6rem 1.1rem',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    textDecoration: 'none',
                  }}
                >
                  ⬇ Download PDF
                </a>
                <a
                  href={resolvedPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: '#0ea5e9',
                    color: '#ffffff',
                    padding: '0.6rem 1.1rem',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    textDecoration: 'none',
                  }}
                >
                  Open Fullscreen ↗
                </a>
              </>
            )}
            <Link
              to="/"
              style={{
                background: 'rgba(255,255,255,0.12)',
                color: '#e2e8f0',
                padding: '0.6rem 1rem',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: '0.88rem',
                textDecoration: 'none',
              }}
            >
              Home
            </Link>
          </div>
        </div>

        {!resolvedPdfUrl ? (
          <div style={{ padding: '3rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
            <h3 style={{ color: '#0f172a', marginBottom: '0.5rem' }}>
              {isInvoice ? 'Invoice Not Specified' : 'Report File Not Specified'}
            </h3>
            <p>
              {isInvoice
                ? 'Please scan a valid NationalsLab invoice QR code or open the link from your booking history.'
                : 'Please scan a valid NationalsLab report QR code or open the link from your booking history.'}
            </p>
          </div>
        ) : (
          <div style={{ background: '#f1f5f9', padding: '1rem' }}>
            <iframe
              title={isInvoice ? 'Diagnostic Lab Invoice PDF' : 'Diagnostic Lab Report PDF'}
              src={resolvedPdfUrl}
              style={{
                width: '100%',
                height: '78vh',
                border: '1px solid #cbd5e1',
                borderRadius: '10px',
                background: '#ffffff',
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default ReportViewerPage;
