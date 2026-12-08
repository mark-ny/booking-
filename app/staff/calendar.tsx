import { stamp } from "../../lib/format";
type Entry = {
  id: string;
  label: string;
  kind: string;
  start_at: Date;
  end_at: Date;
  booking_id: string | null;
};
const dayKey = (t: Date) => new Date(+t + 10800000).toISOString().slice(0, 10);
export function Month({
  entries,
  venue,
  month,
}: {
  entries: Entry[];
  venue: string;
  month?: string;
}) {
  const today = dayKey(new Date());
  const selected =
    month && /^20\d{2}-(0[1-9]|1[012])$/.test(month)
      ? month
      : today.slice(0, 7);
  const first = new Date(selected + "-01T12:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const link = (step: number) =>
    "/staff?venue=" +
    venue +
    "&month=" +
    new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step, 1))
      .toISOString()
      .slice(0, 7) +
    "#calendar";
  return (
    <div className="month">
      <div className="monthHead">
        <a href={link(-1)} aria-label="Previous month">
          ←
        </a>
        <h3>
          {first.toLocaleString("en-GB", {
            timeZone: "Africa/Nairobi",
            month: "long",
            year: "numeric",
          })}
        </h3>
        <a href={link(1)} aria-label="Next month">
          →
        </a>
      </div>
      <div className="monthGrid">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <strong className="weekday" key={d}>
            {d}
          </strong>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <div aria-hidden key={"pad" + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const key = selected + "-" + String(i + 1).padStart(2, "0");
          const items = entries.filter(
            (e) =>
              dayKey(e.start_at) <= key &&
              dayKey(new Date(+e.end_at - 1)) >= key,
          );
          return (
            <div
              className={
                "cell " +
                (items.length ? "occupied " : "") +
                (today === key ? "today" : "")
              }
              key={key}
            >
              <time dateTime={key}>{i + 1}</time>
              {items.map((e) => (
                <a
                  key={e.id}
                  href={"#slot-" + e.id}
                  aria-label={
                    e.label + ", " + e.kind + ", " + stamp(e.start_at)
                  }
                >
                  <span>{e.kind}</span>
                </a>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
