import type { Space } from "../lib/read";
export function Field({
  label,
  name,
  type = "text",
  value,
  required = true,
  ...props
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  min?: string | number;
  max?: string | number;
  step?: string;
  maxLength?: number;
  placeholder?: string;
  pattern?: string;
  autoComplete?: string;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        name={name}
        defaultValue={value}
        required={required}
        {...props}
      />
    </label>
  );
}
export function Area({
  label,
  name,
  value,
  required = false,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      <textarea name={name} defaultValue={value} required={required} />
    </label>
  );
}
export function SpaceField({
  spaces,
}: {
  spaces: Pick<Space, "id" | "name">[];
}) {
  return (
    <label>
      Event space
      <select name="space">
        {spaces.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Dates() {
  return (
    <div className="pair">
      <Field label="Start · Nairobi" type="datetime-local" name="start" />
      <Field label="End · Nairobi" type="datetime-local" name="end" />
    </div>
  );
}
export function EnquiryFields({
  spaces,
}: {
  spaces: Pick<Space, "id" | "name">[];
}) {
  return (
    <>
      <div className="pair">
        <Field
          label="Your name"
          name="guest"
          autoComplete="name"
          maxLength={100}
        />
        <Field label="Phone or email" name="contact" maxLength={160} />
      </div>
      <div className="pair">
        <Field
          label="Event type"
          name="event"
          placeholder="e.g. Wedding reception"
        />
        <Field label="Number of guests" name="guests" type="number" min={1} />
      </div>
      <SpaceField spaces={spaces} />
      <Dates />
      <Area label="Anything else? (optional)" name="notes" />
    </>
  );
}
