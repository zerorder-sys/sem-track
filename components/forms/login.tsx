"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, message } from "@/lib/client";
import { password } from "@/lib/validation";
const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter your username"),
  password: z.string().min(1, "Enter your password"),
  accessCode: z.string().optional(),
});
export function LoginForm() {
  const router = useRouter();
  const [visible, setVisible] = useState(false),
    [code, setCode] = useState(false),
    [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  return (
    <form
      className="stack"
      onSubmit={handleSubmit(async (data) => {
        setError("");
        try {
          const result = await signIn("credentials", { ...data, redirect: false, callbackUrl: "/" });
          if (!result?.ok || result.error)
            setError("Sign-in unsuccessful. Check your credentials and access code, or try again later.");
          else {
            router.replace("/");
            router.refresh();
          }
        } catch {
          setError("Unable to reach the sign-in service. Please try again.");
        }
      })}
    >
      <label>
        Username or college email
        <input autoComplete="username" placeholder="Enter your username" {...register("username")} />
        {errors.username && <small>{errors.username.message}</small>}
      </label>
      <label>
        Password
        <span className="input-action">
          <input
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            {...register("password")}
          />
          <button
            type="button"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </span>
        {errors.password && <small>{errors.password.message}</small>}
      </label>
      <button className="link-btn start" type="button" onClick={() => setCode(!code)} aria-expanded={code}>
        <KeyRound size={14} />
        {code ? "Hide class access code" : "Have a class access code?"}
      </button>
      {code && (
        <label>
          Personal class access code
          <input type="password" autoComplete="off" {...register("accessCode")} />
          <small>Required while using a shared class password.</small>
        </label>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? <LoaderCircle className="spin" size={17} /> : null}Sign in <ArrowRight size={16} />
      </Button>
    </form>
  );
}
const changeSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: password, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
export function PasswordForm() {
  const [error, setError] = useState(""),
    {
      register,
      handleSubmit,
      formState: { errors, isSubmitting },
    } = useForm<z.infer<typeof changeSchema>>({ resolver: zodResolver(changeSchema) });
  return (
    <form
      className="stack"
      onSubmit={handleSubmit(async ({ currentPassword, newPassword }) => {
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
        <label key={k}>
          {["Current password", "New password", "Confirm new password"][i]}
          <input type="password" autoComplete={i ? "new-password" : "current-password"} {...register(k)} />
          {errors[k] && <small className="error">{errors[k].message}</small>}
        </label>
      ))}
      <small>Use at least 12 characters. Changing your password signs you out on all devices.</small>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        Change password
      </Button>
    </form>
  );
}
