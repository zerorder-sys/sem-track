"use client";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { api, message } from "@/lib/client";
import { password } from "@/lib/validation";
const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter your username"),
  password: z.string().min(1, "Enter your password"),
  accessCode: z.string().optional(),
  captchaAnswer: z.string().trim().regex(/^\d{1,3}$/, "Enter the answer to the question"),
});
type Challenge = { question: string; token: string; expiresAt: number };
const unavailable = "Verification is unavailable. Request a new question and try again.";
const expired = "Your verification question expired. Please answer the new question and sign in again.";
async function requestCaptcha(signal?: AbortSignal): Promise<Challenge> {
  const response = await fetch("/api/auth/captcha", { cache: "no-store", signal }),
    payload = (await response.json()) as {
      success?: boolean;
      data?: { challenge?: string; token?: string; expiresAt?: number };
    };
  if (
    !response.ok ||
    !payload.success ||
    !payload.data?.challenge ||
    !payload.data.token ||
    typeof payload.data.expiresAt !== "number" ||
    !Number.isFinite(payload.data.expiresAt)
  )
    throw new Error("Captcha unavailable");
  return {
    question: payload.data.challenge,
    token: payload.data.token,
    expiresAt: payload.data.expiresAt,
  };
}
export function LoginForm() {
  const router = useRouter();
  const [code, setCode] = useState(false),
    [error, setError] = useState(""),
    [captcha, setCaptcha] = useState<Challenge | null>(null),
    [expiredToken, setExpiredToken] = useState<string | null>(null),
    [captchaError, setCaptchaError] = useState(""),
    [captchaLoading, setCaptchaLoading] = useState(true);
  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    setCaptchaError("");
    try {
      setCaptcha(await requestCaptcha());
    } catch {
      setCaptcha(null);
      setCaptchaError(unavailable);
    } finally {
      setCaptchaLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!captcha) return;
    const timer = window.setTimeout(
      () => setExpiredToken(captcha.token),
      Math.max(0, captcha.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [captcha]);
  useEffect(() => {
    const controller = new AbortController();
    requestCaptcha(controller.signal).then(
      (challenge) => {
        if (controller.signal.aborted) return;
        setCaptcha(challenge);
        setCaptchaLoading(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setCaptcha(null);
        setCaptchaError(unavailable);
        setCaptchaLoading(false);
      },
    );
    return () => controller.abort();
  }, []);
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  return (
    <form
      className="stack"
      onSubmit={handleSubmit(async (data) => {
        setError("");
        if (captchaLoading || !captcha) {
          setError(unavailable);
          return;
        }
        if (expiredToken === captcha.token) {
          setError(expired);
          resetField("captchaAnswer");
          await loadCaptcha();
          return;
        }
        try {
          const result = await signIn("credentials", {
            ...data,
            captchaToken: captcha.token,
            redirect: false,
            callbackUrl: "/",
          });
          if (!result?.ok || result.error) {
            setError(
              expiredToken === captcha.token
                ? expired
                : "Sign-in unsuccessful. Check your credentials, verification answer and access code, or try again later.",
            );
            resetField("captchaAnswer");
            await loadCaptcha();
          } else {
            router.replace("/");
            router.refresh();
          }
        } catch {
          setError("Unable to reach the sign-in service. Please try again.");
          resetField("captchaAnswer");
          await loadCaptcha();
        }
      })}
    >
      <label>
        Username or college email
        <input autoComplete="username" placeholder="Enter your username" {...register("username")} />
        {errors.username && <small>{errors.username.message}</small>}
      </label>
      <PasswordField
        label="Password"
        autoComplete="current-password"
        placeholder="Enter your password"
        error={errors.password?.message}
        {...register("password")}
      />
      <label>
        Verification check
        <span data-testid="captcha-question" aria-live="polite">
          {captchaLoading ? "Loading…" : (captcha?.question ?? "Unavailable")}
        </span>
        <input
          aria-label="Verification answer"
          autoComplete="off"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="Enter the answer"
          {...register("captchaAnswer")}
        />
        {errors.captchaAnswer && <small>{errors.captchaAnswer.message}</small>}
      </label>
      {captcha && expiredToken === captcha.token && !captchaLoading && (
        <p role="status" className="muted">
          This verification question has expired. Choose New question to continue.
        </p>
      )}
      <button
        className="link-btn start"
        type="button"
        onClick={() => {
          resetField("captchaAnswer");
          void loadCaptcha();
        }}
        disabled={captchaLoading || isSubmitting}
      >
        <RefreshCw size={14} className={captchaLoading ? "spin" : undefined} />
        New question
      </button>
      {captchaError && (
        <p role="alert" className="error">
          {captchaError}
        </p>
      )}
      <button className="link-btn start" type="button" onClick={() => setCode(!code)} aria-expanded={code}>
        <KeyRound size={14} />
        {code ? "Hide class access code" : "Have a class access code?"}
      </button>
      {code && (
        <PasswordField
          label="Personal class access code"
          autoComplete="off"
          hint="Required while using a shared class password."
          {...register("accessCode")}
        />
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting || captchaLoading || !captcha}>
        {isSubmitting ? <LoaderCircle className="spin" size={17} /> : null}Sign in <ArrowRight size={16} />
      </Button>
    </form>
  );
}
const changeSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: password, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
export function PasswordForm({ canSkip = false }: { canSkip?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState(""),
    [skipping, setSkipping] = useState(false),
    {
      register,
      handleSubmit,
      formState: { errors, isSubmitting },
    } = useForm<z.infer<typeof changeSchema>>({ resolver: zodResolver(changeSchema) });
  return (
    <form
      className="stack"
      onSubmit={handleSubmit(async ({ currentPassword, newPassword }) => {
        if (skipping) return;
        setError("");
        try {
          await api("/api/auth/change-password", "POST", { currentPassword, newPassword });
          await signOut({ callbackUrl: "/login?changed=1" });
        } catch (e) {
          setError(message(e));
        }
      })}
    >
      {(["currentPassword", "newPassword", "confirm"] as const).map((k, i) => (
        <PasswordField
          key={k}
          label={["Current password", "New password", "Confirm new password"][i]}
          autoComplete={i ? "new-password" : "current-password"}
          error={errors[k]?.message}
          {...register(k)}
        />
      ))}
      <small>Use at least 12 characters. Changing your password signs you out on all devices.</small>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting || skipping}>
        Change password
      </Button>
      {canSkip && (
        <Button
          variant="secondary"
          disabled={isSubmitting || skipping}
          onClick={async () => {
            setError("");
            setSkipping(true);
            try {
              await api("/api/auth/skip-password-change", "POST", { skip: true });
              router.replace("/");
              router.refresh();
            } catch (e) {
              setError(message(e));
              setSkipping(false);
            }
          }}
        >
          {skipping && <LoaderCircle className="spin" size={17} aria-hidden="true" />}
          Skip for now
        </Button>
      )}
    </form>
  );
}
