"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SignIn, SignUp } from "@clerk/nextjs";
import { usePathname, useSearchParams } from "next/navigation";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { ACCOUNT_TYPES, applicationStartPath, guideParams, isRegistrationMode, type RegistrationMode } from "@/lib/workspace/draft-start";
import styles from "./clerk-auth-page.module.css";

export function GuideAuth({ action }: { action: "sign-in" | "sign-up" }) {
  const query = useSearchParams();
  const pathname = usePathname();
  const requested = query.get("redirect_url");
  const guide = guideParams(requested) ?? (!requested && action === "sign-up" ? new URLSearchParams() : null);
  const initialMode = guide?.get("mode") ?? query.get("account_type");
  const [choice, setChoice] = useState<RegistrationMode>();
  const mode = choice ?? (isRegistrationMode(initialMode) ? initialMode : "individual");
  if (action === "sign-up") guide?.set("mode", mode);
  const target = guide ? applicationStartPath(guide) : undefined;
  const returnQuery = target ? "?" + new URLSearchParams({ redirect_url: target }) : "";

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
    {pathname.replace(/\/$/, "") === "/sign-up" && <section className={styles.accountChoices}>
      <FieldSet className="gap-2">
        <FieldLegend variant="label">账号类型 <span aria-hidden="true">*</span></FieldLegend>
        <div className={styles.accountOptions}>
          {(Object.keys(ACCOUNT_TYPES) as RegistrationMode[]).map(type => <label key={type}>
            <input type="radio" name="account-type" value={type} required checked={mode === type} onChange={() => selectMode(type)} />
            {ACCOUNT_TYPES[type]}
          </label>)}
        </div>
      </FieldSet>
    </section>}
    <SignUp routing="path" path="/sign-up" unsafeMetadata={{ accountType: mode }}
      forceRedirectUrl={target} signInForceRedirectUrl={target} signInUrl={`/sign-in${returnQuery}`} />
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
