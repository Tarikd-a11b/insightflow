/** iF monogramı: i ile F aynı gövdeyi paylaşır; i'nin noktası (mavi hücre) içgörü, koyu gövde yerinde kalan veri. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden>
      <rect x="12" y="18" width="7.5" height="26" rx="1.5" fill="currentColor" />
      <rect x="12" y="5" width="7.5" height="7.5" rx="1.5" className="fill-primary" />
      <rect x="12" y="18" width="28" height="7.5" rx="1.5" fill="currentColor" />
      <rect x="12" y="30" width="19" height="7.5" rx="1.5" fill="currentColor" />
    </svg>
  );
}
