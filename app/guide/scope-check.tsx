"use client";

import { useAuth } from "@clerk/nextjs";
import { ArrowRight, Check, Minus, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ACCOUNT_TYPES, applicationStartPath, isTripPurpose, isValidCount, MAX_AGE, MAX_TRAVELLERS, recommendAccountType, TRIP_PURPOSES,
  type TripPurpose,
} from "@/lib/workspace/draft-start";
import styles from "./guide.module.css";

const ages = Array.from({ length: MAX_AGE + 1 }, (_, index) => index);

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

  function updateCount(value: string) {
    countInput.current?.setCustomValidity("");
    setCountEdited(true);
    setCountText(value);
  }

  return <section id="guide" className={`public-shell ${styles.guide}`} aria-labelledby="guide-heading">
    <Card>
      <CardHeader>
        <CardTitle><h2 id="guide-heading">申请指南</h2></CardTitle>
        <CardDescription>选好出行信息，看看这次行程适合用哪种账号。</CardDescription>
      </CardHeader>
      <form id="home-start" aria-labelledby="guide-heading" method="get" action={isSignedIn ? "/applications/new" : "/sign-up"}>
        <CardContent>
          <FieldGroup className={styles.questions}>
            <Field>
              <FieldLabel htmlFor="guide-age">你的年龄</FieldLabel>
              <NativeSelect id="guide-age" value={age} onChange={event => {
                setAgeEdited(true);
                setAge(Number(event.target.value));
              }}>
                {ages.map(value => <option value={value} key={value}>{value} 岁</option>)}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="traveller-count">出行人数（含自己）</FieldLabel>
              <div className={styles.counter}>
                <Button type="button" variant="outline" size="icon" aria-label="减少一人"
                  disabled={!validCount || count <= 1} onClick={() => updateCount(String(count - 1))}><Minus aria-hidden="true" /></Button>
                <Input ref={countInput} id="traveller-count" type="number" inputMode="numeric" required min="1" max={MAX_TRAVELLERS} step="1"
                  value={countText} onChange={event => updateCount(event.target.value)}
                  onInvalid={event => event.currentTarget.setCustomValidity(`请输入 1 到 ${MAX_TRAVELLERS} 之间的整数。`)} />
                <Button type="button" variant="outline" size="icon" aria-label="增加一人"
                  disabled={count >= MAX_TRAVELLERS} onClick={() => updateCount(String(validCount ? count + 1 : 1))}><Plus aria-hidden="true" /></Button>
              </div>
            </Field>
            <FieldSet>
              <FieldLegend variant="label" id="guide-purpose">赴澳目的</FieldLegend>
              <ToggleGroup type="single" variant="outline" spacing={1} size="lg" aria-labelledby="guide-purpose"
                className={styles.purposes} value={purpose ?? ""} onValueChange={value => {
                  if (isTripPurpose(value)) setPurpose(value);
                }}>
                {Object.entries(TRIP_PURPOSES).map(([value, label]) => <ToggleGroupItem key={value} value={value}>
                  {label}{purpose === value && <Check aria-hidden="true" />}
                </ToggleGroupItem>)}
              </ToggleGroup>
            </FieldSet>
          </FieldGroup>
        </CardContent>
        <CardFooter className={styles.footer}>
          <p aria-live="polite" className={styles.result}>
            {recommended && <>建议使用 <strong>{ACCOUNT_TYPES[recommended]}</strong></>}
          </p>
          {isSignedIn
            ? [...query].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)
            : <input type="hidden" name="redirect_url" value={applicationStartPath(query)} />}
          <Button type="submit" size="lg">
            {isSignedIn ? "开始准备申请" : "注册并开始准备"} <ArrowRight aria-hidden="true" data-icon="inline-end" />
          </Button>
        </CardFooter>
      </form>
    </Card>
  </section>;
}
