import type { GeneratedQuestion } from "./generate-questions";

export type QuestionRiskFlag =
  | "time_sensitive"
  | "ranking_or_superlative"
  | "geography_sensitive"
  | "subjective_wording"
  | "multiple_answer_risk"
  | "image_required";

type RiskScanQuestion = Pick<
  GeneratedQuestion,
  "prompt" | "options" | "factBlurb"
>;

const RULES: Array<{ flag: QuestionRiskFlag; pattern: RegExp }> = [
  {
    flag: "time_sensitive",
    pattern: /\b(current|currently|today|newest|latest|as of|record|modern|recent|now)\b/i,
  },
  {
    flag: "ranking_or_superlative",
    pattern: /\b(first|largest|oldest|biggest|smallest|longest|shortest|most|least|best|only|record)\b/i,
  },
  {
    flag: "geography_sensitive",
    pattern: /\b(country|countries|capital|state|city|world|national|continent|territory|province|region)\b/i,
  },
  {
    flag: "subjective_wording",
    pattern: /\b(best|greatest|favorite|famous|popular|iconic|legendary|often called)\b/i,
  },
  {
    flag: "multiple_answer_risk",
    pattern: /\b(except|not|all of these|both|either|neither|which of these)\b/i,
  },
  {
    flag: "image_required",
    pattern:
      /\b(?:this|that|the|pictured|shown)\s+(?:sign|image|photo|picture|logo|flag|symbol|map|chart)\b|\b(?:shown|pictured|visible)\s+(?:above|below|here)\b/i,
  },
];

function scanText(question: RiskScanQuestion): string {
  return [question.prompt, ...question.options, question.factBlurb]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function riskFlagsForQuestion(
  question: RiskScanQuestion,
): QuestionRiskFlag[] {
  const text = scanText(question);
  return RULES.filter((rule) => rule.pattern.test(text)).map(
    (rule) => rule.flag,
  );
}

const SUBJECTIVE_PATTERN = RULES.find(
  (rule) => rule.flag === "subjective_wording",
)!.pattern;

const IMAGE_REQUIRED_PATTERN = RULES.find(
  (rule) => rule.flag === "image_required",
)!.pattern;

/** Objective proper-noun award titles and sales terms that contain "best". */
const OBJECTIVE_BEST_PHRASE =
  /\b(?:academy award|oscar|grammy|emmy|tony|golden globe|bafta)(?:\s+award)?\s+for\s+best\b|\bbest[- ]sell(?:er|ing)\b/gi;

/** Deterministic risks that cannot be made safe by verifier confidence alone.
 * Other flags remain evidence for the audit ledger and are explicitly checked
 * by the verifier for adequate date/metric/geography context.
 *
 * `subjective_wording` only blocks when it appears in the prompt itself (after
 * stripping objective award titles like "Academy Award for Best ..."). Words
 * like "famous" or "iconic" inside a factBlurb or option title are recorded in
 * `riskFlagsForQuestion` for auditing without discarding verified questions. */
export function blockingRiskFlagsForQuestion(
  question: RiskScanQuestion,
): QuestionRiskFlag[] {
  const flags: QuestionRiskFlag[] = [];
  if (IMAGE_REQUIRED_PATTERN.test(scanText(question))) {
    flags.push("image_required");
  }
  const promptWithoutObjectiveBest = question.prompt.replace(
    OBJECTIVE_BEST_PHRASE,
    "",
  );
  if (SUBJECTIVE_PATTERN.test(promptWithoutObjectiveBest)) {
    flags.push("subjective_wording");
  }
  return flags;
}
