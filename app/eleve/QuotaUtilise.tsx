export default function QuotaUtilise({
  utilisees,
  limite,
}: {
  utilisees: number;
  limite: number | null;
}) {
  if (limite === null || limite <= 0) return null;
  const pourcentage = Math.min(100, Math.max(0, Math.round((utilisees / limite) * 100)));

  return (
    <div className="student-quota-meter">
      <div className="student-quota-meter-label">
        <span>Quota utilisé</span>
        <strong>{pourcentage}%</strong>
      </div>
      <div
        className="student-quota-meter-track"
        role="progressbar"
        aria-label="Pourcentage du quota quotidien utilisé"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pourcentage}
      >
        <span style={{ width: `${pourcentage}%` }} />
      </div>
    </div>
  );
}
