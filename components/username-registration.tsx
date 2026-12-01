"use client";

import { useRef, useState, type FormEvent } from "react";
import { useSignUp } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { RegistrationMode } from "@/lib/workspace/draft-start";
import styles from "./clerk-auth-page.module.css";

const errorMessages: Record<string, string> = {
  form_identifier_exists: "这个用户名已被使用，请换一个，或登录已有账号。",
  form_identifier_exists__username: "这个用户名已被使用，请换一个，或登录已有账号。",
  form_username_invalid_character: "请尝试使用英文字母和数字组合成用户名。",
  form_username_needs_non_number_char: "用户名需要包含至少一个非数字字符。",
  form_username_invalid_length: "用户名长度不符合要求，请调整后再试。",
  form_password_length_too_short: "密码太短，请增加字符数。",
  form_password_not_strong_enough: "请设置更难猜的密码，可以使用几个无关词语的组合。",
  form_password_pwned: "这个密码曾出现在泄露记录中，请换一个新密码。",
  form_password_matches_identifier: "请设置与用户名不同的密码。",
  form_password_no_number: "密码中需要包含数字。",
  form_password_no_lowercase: "密码中需要包含小写字母。",
  form_password_no_uppercase: "密码中需要包含大写字母。",
  form_password_no_special_char: "密码中需要包含特殊字符。",
  form_password_size_in_bytes_exceeded: "密码过长，请缩短后再试。",
  captcha_invalid: "安全验证未通过，请重试。",
  captcha_unavailable: "安全验证暂时无法加载，请刷新后重试。",
  too_many_requests: "操作过于频繁，请稍后再试。",
  signup_rate_limit_exceeded: "注册请求过于频繁，请稍后再试。",
};

// Authentication links can also arrive from a protected application page.
function returnToApp(target?: string | null) {
  if (target) {
    try {
      const url = new URL(target, window.location.origin);
      const authPage = /^\/sign-(?:up|in)(?:\/|$)/.test(url.pathname);
      if (url.origin === window.location.origin && !url.pathname.startsWith("//") && !authPage) {
        return url.pathname + url.search + url.hash;
      }
    } catch { /* An invalid return URL falls back to starting an application. */ }
  }
  return "/applications/new";
}

export function UsernameRegistration({ mode, returnUrl, signInUrl }: {
  mode: RegistrationMode;
  returnUrl?: string | null;
  signInUrl: string;
}) {
  const { signUp, errors, fetchStatus } = useSignUp();
  const router = useRouter();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const usernameError = errors.fields.username;
  const passwordError = errors.fields.password;
  const minLength = passwordError?.code === "form_password_length_too_short"
    ? passwordError.longMessage?.match(/\d+/)?.[0] : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setNotice("");
    try {
      const destination = returnToApp(returnUrl);
      const handoff = "?" + new URLSearchParams({ redirect_url: destination });
      if (signUp.status !== "complete") {
        const { error } = await signUp.password({
          username: username.trim(), password, unsafeMetadata: { accountType: mode }, locale: "zh-CN",
        });
        if (error) {
          setNotice(errorMessages[error.code] ?? "注册未完成，请检查填写的信息后再试。");
          return;
        }
      }

      if (signUp.status === "complete") {
        const { error } = await signUp.finalize({ navigate: ({ session, decorateUrl }) => {
          const next = session.currentTask ? `/sign-up/tasks/${session.currentTask.key}${handoff}` : destination;
          window.location.assign(decorateUrl(next));
        } });
        if (error) setNotice("账号已创建，请重试以完成登录。");
        return;
      }

      if (signUp.status === "missing_requirements") {
        // Clerk's existing pages resume this attempt, including after a refresh.
        let step = "continue";
        if (signUp.protectCheck || signUp.missingFields.includes("protect_check")) step = "protect-check";
        else if (signUp.unverifiedFields.includes("email_address")) step = "verify-email-address";
        else if (signUp.unverifiedFields.includes("phone_number")) step = "verify-phone-number";
        router.replace(`/sign-up/${step}${handoff}`);
        return;
      }
      setNotice("注册未完成，请重新提交。");
    } catch {
      setNotice("暂时无法完成注册，请检查网络后重试。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <section className={styles.usernameCard} aria-labelledby="username-registration-heading">
    <h1 id="username-registration-heading">使用用户名注册</h1>
    <form method="post" onSubmit={submit}>
      <FieldGroup>
        <Field data-invalid={!!usernameError}>
          <FieldLabel htmlFor="signup-username">用户名 <span aria-hidden="true">*</span></FieldLabel>
          <Input id="signup-username" name="username" type="text" autoComplete="username" autoCapitalize="none"
            autoCorrect="off" spellCheck={false} required pattern=".*\S.*" value={username}
            aria-invalid={!!usernameError} aria-describedby={usernameError ? "username-error" : undefined}
            onChange={event => setUsername(event.target.value)} />
          {usernameError && <FieldError id="username-error">{errorMessages[usernameError.code] ?? "请检查用户名后再试。"}</FieldError>}
        </Field>
        <Field data-invalid={!!passwordError}>
          <div className={styles.passwordLabel}>
            <FieldLabel htmlFor="signup-password">密码 <span aria-hidden="true">*</span></FieldLabel>
            <Button type="button" size="sm" variant="ghost" aria-controls="signup-password"
              aria-pressed={showPassword} onClick={() => setShowPassword(shown => !shown)}>显示密码</Button>
          </div>
          <Input id="signup-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" required value={password}
            aria-invalid={!!passwordError} aria-describedby={passwordError ? "password-hint password-error" : "password-hint"}
            onChange={event => setPassword(event.target.value)} />
          <FieldDescription id="password-hint">建议使用至少 15 个字符，可以组合几个无关的词语。</FieldDescription>
          {passwordError && <FieldError id="password-error">
            {minLength ? `密码至少需要 ${minLength} 个字符。` : errorMessages[passwordError.code] ?? "请更换一个符合要求的密码。"}
          </FieldError>}
        </Field>
      </FieldGroup>
      <div id="clerk-captcha" />
      {notice && !usernameError && !passwordError && <FieldError>{notice}</FieldError>}
      <Button type="submit" disabled={busy || fetchStatus === "fetching"}>{busy ? "正在注册…" : "注册账号"}</Button>
    </form>
    <p>已有账号？ <Link className="text-link" href={signInUrl}>登录</Link></p>
  </section>;
}
