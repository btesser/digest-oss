// Keep the optical observation separate from journal and photo assessments.
export function ThroneVisibleRed({ detected }: { detected?: boolean | null }) {
  if (detected == null) return null;
  return (
    <span className="throne-visible-red" data-flagged={detected}>
      {detected ? "Throne beta flagged visible red" : "Throne beta didn’t flag visible red"}
    </span>
  );
}
