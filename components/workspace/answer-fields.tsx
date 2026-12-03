import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ANSWER_LABELS, answerDisplay, choicesFor, isMultiChoice, isRequiredAnswer, legacyFields, visibleFields,
  type Answers, type AnswerKey, type Step,
} from "@/lib/workspace/model";
import type { AnswerErrors } from "./editor-types";
import { InlinePreparationHelp } from "./inline-preparation-help";

const dateFields = new Set<AnswerKey>(["birthDate", "passportExpiry", "arrivalDate", "departureDate"]);
const longFields = new Set<AnswerKey>(["refusalDetails", "hostAddress", "occupationDetails", "returnOther", "fundingOther"]);
const autoComplete: Partial<Record<AnswerKey, string>> = {
  givenNames: "given-name", familyName: "family-name", birthDate: "bday", email: "email", residenceCountry: "country",
};
const hints: Partial<Record<AnswerKey, string>> = {
  refusalDetails: "请写明拒签的国家或地区、大致时间及当时告知的原因。",
  occupationDetails: "可填写职业、单位或学校名称。选择「其他」时，请说明你的实际情况。",
};

export function AnswerFields({ step, answers, errors, onChange }: {
  step: Step; answers: Answers; errors: AnswerErrors;
  onChange: <K extends AnswerKey>(key: K, value: Answers[K]) => void;
}) {
  const previous = legacyFields(step, answers);
  function field(key: AnswerKey) {
    const error = errors[key];
    const multiple = isMultiChoice(key);
    const hint = hints[key] ?? (multiple ? "可多选。" : undefined);
    const isName = key === "givenNames" || key === "familyName";
    const required = isRequiredAnswer(key, answers);
    const descriptionId = [isName && "passport-name-hint", hint && key + "-hint", error && key + "-error"].filter(Boolean).join(" ") || undefined;
    const options = choicesFor(key);
    const mark = required ? <span aria-hidden="true"> *</span> : !isName && "（选填）";
    const help = hint && <FieldDescription id={key + "-hint"}>{hint}</FieldDescription>;
    const problem = error && <FieldError id={key + "-error"}>{error}</FieldError>;
    if (options && (key === "citizenshipCountry" || key === "residenceCountry")) {
      return <Field key={key} data-invalid={!!error}>
        <FieldLabel htmlFor={key}>{ANSWER_LABELS[key]}{mark}</FieldLabel>
        <NativeSelect id={key} name={key} required={required} autoComplete={autoComplete[key]}
          value={answers[key]} aria-describedby={descriptionId} aria-invalid={!!error}
          onChange={event => onChange(key, event.target.value)}>
          <option value="">请选择</option>
          {Object.entries(options).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}
        </NativeSelect>{problem}
      </Field>;
    }
    if (options) return <FieldSet key={key} data-invalid={!!error} aria-describedby={descriptionId}>
      <FieldLegend variant="label" id={key + "-label"}>{ANSWER_LABELS[key]}{mark}</FieldLegend>
      {help}
      {multiple
        ? <ToggleGroup type="multiple" value={answers[key]} variant="outline" size="lg" spacing={2}
            aria-labelledby={key + "-label"} aria-describedby={descriptionId} aria-invalid={!!error}
            className="flex-wrap [&>[data-slot=toggle-group-item]]:min-h-12" onValueChange={value => onChange(key, value)}>
            {Object.entries(options).map(([value, [label]], index) =>
              <ToggleGroupItem key={value} value={value} id={index ? key + "-" + value : key}>
                {answers[key].includes(value) && <span aria-hidden="true">✓</span>}{label}
              </ToggleGroupItem>)}
          </ToggleGroup>
        : <div className="workspace-choices" role="radiogroup" aria-labelledby={key + "-label"} aria-required={required} aria-invalid={!!error}>{Object.entries(options).map(([value, [label]], index) =>
            <label className="workspace-choice" key={value}>
              <input type="radio" name={key} id={index ? key + "-" + value : key} value={value}
                checked={answers[key] === value} required={required} aria-describedby={descriptionId}
                onChange={() => onChange(key, value)} />{label}
            </label>)}</div>}
      {problem}
      {key === "cities" && <InlinePreparationHelp passageId="visit.itinerary" />}
      {key === "returnPlans" && <InlinePreparationHelp passageId="evidence.return" />}
    </FieldSet>;
    const props = { id: key, name: key, value: answers[key], maxLength: 4000, autoComplete: autoComplete[key],
      required, "aria-invalid": !!error, "aria-describedby": descriptionId,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(key, event.target.value) };
    return <Field key={key} data-invalid={!!error}>
      <FieldLabel htmlFor={key}>{ANSWER_LABELS[key]}{mark}</FieldLabel>
      {help}
      {longFields.has(key) ? <Textarea rows={3} {...props} /> :
        <Input type={dateFields.has(key) ? "date" : key === "email" ? "email" : "text"}
          inputMode={key === "fundingAmount" ? "decimal" : undefined} {...props} />}
      {problem}
    </Field>;
  }
  return <FieldGroup>
    <p className="workspace-meta">带 * 的项目为必填项。</p>
    {step === "identity" && <FieldSet aria-describedby="passport-name-hint">
      <FieldLegend variant="label">护照（passport）姓名 <span aria-hidden="true">*</span></FieldLegend>
      <FieldDescription id="passport-name-hint">按护照（passport）上的拼写填写，姓和名至少填一项。</FieldDescription>
      <FieldGroup>{field("givenNames")}{field("familyName")}</FieldGroup>
    </FieldSet>}
    {visibleFields(step, answers).filter(key => key !== "familyName" && key !== "givenNames").map(field)}
    {previous.length > 0 && <details>
      <summary>查看以前保存的回答</summary>
      <dl>{previous.map(key => <div key={key}><dt>{ANSWER_LABELS[key]}</dt>
        <dd className="workspace-prewrap">{answerDisplay(key, answers[key])}</dd></div>)}</dl>
    </details>}
  </FieldGroup>;
}
