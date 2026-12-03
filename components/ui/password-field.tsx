"use client";

import { useId, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";

type PasswordFieldProps = Omit<ComponentProps<"input">, "type" | "children"> & {
  label: string;
  hint?: string;
  error?: string;
};

export function PasswordField({ label, hint, error, id, ...input }: PasswordFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  const action = `${visible ? "Hide" : "Show"} ${label.toLowerCase()}`;
  const note = error || hint;
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="password-field">
      <label htmlFor={inputId}>{label}</label>
      <div className="input-action">
        <input
          {...input}
          id={inputId}
          type={visible ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${inputId}-note` : undefined}
        />
        <button
          type="button"
          aria-controls={inputId}
          aria-label={action}
          title={action}
          disabled={input.disabled}
          onClick={() => setVisible((shown) => !shown)}
        >
          <Icon size={18} aria-hidden="true" />
        </button>
      </div>
      {note && (
        <small id={`${inputId}-note`} className={error ? "error" : undefined}>
          {note}
        </small>
      )}
    </div>
  );
}
