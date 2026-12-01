"use client";

import { useAuth } from "@clerk/nextjs";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import {
  ACCOUNT_TYPES, applicationStartPath, isValidCount, MAX_AGE, MAX_TRAVELLERS, recommendAccountType, TRIP_PURPOSES, type TripPurpose,
} from "@/lib/workspace/draft-start";
import styles from "./guide.module.css";

export function HomeStartButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const { isSignedIn } = useAuth();
  return <Button type="submit" form="home-start" size="lg" variant={variant}>
    {isSignedIn ? "开始准备申请" : "注册并开始准备"}
  </Button>;
}

export function ScopeCheck() {
  const { isSignedIn } = useAuth();
  const [age, setAge] = useState(30);
  const [countText, setCountText] = useState("1");
  const [purpose, setPurpose] = useState<TripPurpose>();
  const [ageEdited, setAgeEdited] = useState(false);
  const [countEdited, setCountEdited] = useState(false);
  const countInput = useRef<HTMLInputElement>(null);
  const count = Number(countText);
  const validCount = isValidCount(count);
  const recommended = purpose && validCount ? recommendAccountType(age, count, purpose) : null;

  const query = new URLSearchParams();
  if (ageEdited || purpose) query.set("age", String(age));
  if (validCount && (countEdited || purpose)) query.set("count", String(count));
  if (purpose) query.set("purpose", purpose);
  if (recommended) query.set("mode", recommended);
  const target = applicationStartPath(query);

  function updateCount(value: string) {
    setCountEdited(true);
    setCountText(value);
  }

  function validateCount(event: FormEvent<HTMLFormElement>) {
    if (countEdited && countInput.current && !countInput.current.reportValidity()) event.preventDefault();
  }

  return <section id="guide" className={styles.guide} aria-labelledby="guide-heading">
    <div className={`public-shell ${styles.columns}`}>
      <header className={styles.introduction}>
        <h2 id="guide-heading">申请指南</h2>
        <p>告诉我们你的年龄、同行人数和赴澳目的，看看哪种账号适合这次行程。</p>
      </header>
      <div className={styles.scope}>
        <FieldGroup>
          <div>
            <div className={styles.labelRow}>
              <FieldLabel htmlFor="guide-age">你的年龄 <span aria-hidden="true">*</span></FieldLabel>
              <span className={styles.value} aria-hidden="true">{age} 岁</span>
            </div>
            <input id="guide-age" type="range" min="0" max={MAX_AGE} step="1" value={age}
              aria-valuetext={`${age} 岁`} className={styles.range}
              onChange={event => { setAgeEdited(true); setAge(event.currentTarget.valueAsNumber); }} />
          </div>
          <div className={styles.labelRow}>
            <FieldLabel htmlFor="traveller-count">出行总人数（含自己）<span aria-hidden="true">*</span></FieldLabel>
            <div className={styles.counter}>
              <Button type="button" variant="outline" size="icon" aria-label="减少一人"
                disabled={!validCount || count <= 1} onClick={() => updateCount(String(count - 1))}>−</Button>
              <input id="traveller-count" ref={countInput} type="number" inputMode="numeric" required min="1" max={MAX_TRAVELLERS} step="1"
                value={countText} onChange={event => updateCount(event.target.value)} />
              <Button type="button" variant="outline" size="icon" aria-label="增加一人"
                disabled={count >= MAX_TRAVELLERS} onClick={() => updateCount(String(validCount ? count + 1 : 1))}>＋</Button>
            </div>
          </div>
          <FieldSet className="gap-2">
            <FieldLegend variant="label">赴澳目的 <span aria-hidden="true">*</span></FieldLegend>
            <div className={styles.choices}>
              {(Object.keys(TRIP_PURPOSES) as TripPurpose[]).map(value =>
                <label key={value} className={styles.choice}>
                  <input type="radio" name="trip-purpose" value={value} required checked={purpose === value}
                    onChange={() => setPurpose(value)} />
                  {TRIP_PURPOSES[value]}
                </label>)}
            </div>
          </FieldSet>
        </FieldGroup>
        <div className={styles.result} aria-live="polite">
          {recommended && <p>建议选择<strong>{ACCOUNT_TYPES[recommended]}</strong>。你可以在 VBER 按这次行程整理材料，准备好后到自己的 ImmiAccount 递交申请。</p>}
        </div>
        <form id="home-start" method="get" action={isSignedIn ? "/applications/new" : "/sign-up"} onSubmit={validateCount}>
          {isSignedIn
            ? [...query].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)
            : <input type="hidden" name="redirect_url" value={target} />}
          <HomeStartButton />
        </form>
      </div>
    </div>
  </section>;
}
