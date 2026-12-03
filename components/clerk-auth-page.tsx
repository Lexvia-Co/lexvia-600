"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SignIn, SignUp, useAuth } from "@clerk/nextjs";
import { usePathname, useSearchParams } from "next/navigation";
import { UserRound, UsersRound, ContactRound } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { UsernameRegistration } from "./username-registration";
import { ACCOUNT_TYPES, applicationStartPath, guideParams, isRegistrationMode, type RegistrationMode } from "@/lib/workspace/draft-start";
import styles from "./clerk-auth-page.module.css";

const accountIcons = { individual: UserRound, family: ContactRound, group: UsersRound };

export function GuideAuth({ action }: { action: "sign-in" | "sign-up" }) {
  const query = useSearchParams();
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useAuth();
  const requested = query.get("redirect_url");
  const guide = guideParams(requested) ?? (!requested && action === "sign-up" ? new URLSearchParams() : null);
  const initialMode = guide?.get("mode") ?? query.get("account_type");
  const [choice, setChoice] = useState<RegistrationMode>();
  const [useUsername, setUseUsername] = useState<boolean>();
  const mode = choice ?? (isRegistrationMode(initialMode) ? initialMode : "individual");
  if (action === "sign-up") guide?.set("mode", mode);
  const target = guide ? applicationStartPath(guide) : undefined;
  const returnUrl = target ?? requested;
  const returnQuery = returnUrl ? "?" + new URLSearchParams({ redirect_url: returnUrl }) : "";
  const signupStart = action === "sign-up" && pathname.replace(/\/$/, "") === "/sign-up" && !isSignedIn;
  const chooseMethod = signupStart && !query.has("__clerk_ticket") && !query.has("__clerk_invitation_token");
  const usernameMethod = chooseMethod && (useUsername ?? query.get("method") === "username");

  function selectMethod(username: boolean) {
    setUseUsername(username);
    const url = new URL(window.location.href);
    if (username) url.searchParams.set("method", "username");
    else url.searchParams.delete("method");
    window.history.replaceState(null, "", url);
  }

  function selectMode(next: RegistrationMode) {
    setChoice(next);
    const url = new URL(window.location.href);
    if (guide) {
      guide.set("mode", next);
      url.searchParams.set("redirect_url", applicationStartPath(guide));
    } else {
      url.searchParams.set("account_type", next);
    }
    window.history.replaceState(null, "", url);
  }

  if (action === "sign-in") return <SignIn routing="path" path="/sign-in" forceRedirectUrl={target}
    signUpForceRedirectUrl={target} signUpUrl={`/sign-up${returnQuery}`} />;

  return <>
    {signupStart && <Card className={styles.accountChoices}><CardContent>
      <FieldSet className="gap-2">
        <FieldLegend variant="label">账号类型 <span aria-hidden="true">*</span></FieldLegend>
        <div className={styles.typeOptions}>
          {(Object.keys(ACCOUNT_TYPES) as RegistrationMode[]).map(type => {
            const Icon = accountIcons[type];
            return <label key={type}>
              <Icon aria-hidden="true" />
              {ACCOUNT_TYPES[type]}
              <input type="radio" name="account-type" value={type} required checked={mode === type} onChange={() => selectMode(type)} />
            </label>;
          })}
        </div>
      </FieldSet>
      {chooseMethod && <FieldSet className="mt-4 gap-2">
        <FieldLegend variant="label">注册方式 <span aria-hidden="true">*</span></FieldLegend>
        <div className={styles.accountOptions}>
          <label><input type="radio" name="signup-method" checked={!usernameMethod} onChange={() => selectMethod(false)} required />邮箱或其他方式</label>
          <label><input type="radio" name="signup-method" checked={usernameMethod} onChange={() => selectMethod(true)} required />用户名和密码</label>
        </div>
      </FieldSet>}
    </CardContent></Card>}
    {usernameMethod
      ? (isLoaded ? <UsernameRegistration mode={mode} returnUrl={returnUrl} signInUrl={`/sign-in${returnQuery}`} /> : <p role="status">正在打开注册页面…</p>)
      : <SignUp routing="path" path="/sign-up" unsafeMetadata={{ accountType: mode }}
          forceRedirectUrl={target} signInForceRedirectUrl={target} signInUrl={`/sign-in${returnQuery}`} />}
  </>;
}

export function ClerkAuthPage({ label, children }: { label: string; children: ReactNode }) {
  const page = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = page.current;
    if (!root) return;

    // Clerk hard-codes these accessible names outside its localization dictionary.
    const localizeLabels = () => {
      root.querySelector('input[aria-label="Enter verification code"]')?.setAttribute("aria-label", "输入验证码");
      root.querySelector('a[aria-label="Clerk logo"]')?.setAttribute("aria-label", "访问 Clerk 网站");
      root.querySelectorAll('.cl-socialButtonsProviderIcon[aria-label$=" icon"]').forEach(icon => {
        icon.setAttribute("aria-label", icon.getAttribute("aria-label")!.replace(/ icon$/, " 图标"));
      });
    };

    localizeLabels();
    const observer = new MutationObserver(localizeLabels);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-label"] });
    return () => observer.disconnect();
  }, []);

  return <main ref={page} aria-label={label} className={styles.page}>{children}</main>;
}
