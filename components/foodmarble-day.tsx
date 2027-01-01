import { Wind } from "lucide-react";

type Measurement = { date: string; source: string; metric: string; value: string };
type Breath = { date: string; hydrogen_ppm?: number; methane_ppm?: number; fermentation_score?: number };

export function breathTests(metrics: Measurement[], day: string) {
  const tests = new Map<string, Breath>();
  for (const { date, source, metric, value } of metrics) {
    // The importer stores ISO timestamps with the journal offset.
    if (source !== "foodmarble" || !date.startsWith(day + "T")) continue;
    if (metric !== "hydrogen_ppm" && metric !== "methane_ppm" && metric !== "fermentation_score") continue;
    if (!value.trim() || !Number.isFinite(Number(value))) continue;
    const row: Breath = tests.get(date) ?? { date };
    row[metric] = Number(value);
    tests.set(date, row);
  }
  return [...tests.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

const clock = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
});

export function FoodMarbleDay({ tests }: { tests: Breath[] }) {
  if (!tests.length) return null;
  return (
    <section className="breath-day" aria-label="FoodMarble breath tests">
      <h3>
        <Wind size={17} aria-hidden="true" /> FoodMarble breath tests
      </h3>
      <table aria-label="FoodMarble measurements">
        <thead>
          <tr>
            <th>Time</th>
            <th>Hydrogen</th>
            <th>Methane</th>
            <th aria-label="Fermentation score">Score</th>
          </tr>
        </thead>
        <tbody>
          {tests.map((test) => (
            <tr key={test.date}>
              <th scope="row">
                <time dateTime={test.date}>{clock.format(new Date(test.date))}</time>
              </th>
              <td>{test.hydrogen_ppm == null ? "—" : test.hydrogen_ppm.toFixed(1) + " ppm"}</td>
              <td>{test.methane_ppm == null ? "—" : test.methane_ppm.toFixed(1) + " ppm"}</td>
              <td>{test.fermentation_score == null ? "—" : test.fermentation_score.toFixed(1) + "/10"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
