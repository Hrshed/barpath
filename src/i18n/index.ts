import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import de from "./de.json";
import en from "./en.json";
import trLocale from "./tr.json";
import zh from "./zh.json";
import catalog from "../workout/exercise-catalog.json";
export type Language = "en" | "de" | "tr" | "zh";
export type LanguageChoice = Language | "auto";
export function deviceLanguage(languages: readonly string[]): Language {
  const base = (languages[0] ?? "en").toLowerCase().split(/[-_]/)[0];
  return ["en", "de", "tr", "zh"].includes(base) ? (base as Language) : "en";
}
export function chosenLanguage(choice: LanguageChoice): Language {
  return choice === "auto"
    ? deviceLanguage(
        typeof navigator === "undefined"
          ? ["en"]
          : (navigator.languages ?? [navigator.language]),
      )
    : choice;
}
void i18n.use(initReactI18next).init({
  lng: chosenLanguage("auto"),
  fallbackLng: "en",
  supportedLngs: ["en", "de", "tr", "zh"],
  resources: {
    en: { translation: en },
    de: { translation: de },
    tr: { translation: trLocale },
    zh: { translation: zh },
  },
  keySeparator: false,
  nsSeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false, skipOnVariables: true },
  react: { useSuspense: false },
});
export function tr(key: string, values?: Record<string, unknown>): string {
  return i18n.t(key, values ?? {}) as string;
}
export function applyLanguage(choice: LanguageChoice) {
  const lang = chosenLanguage(choice);
  if (i18n.resolvedLanguage !== lang) void i18n.changeLanguage(lang);
  if (typeof document !== "undefined") document.documentElement.lang = lang;
}
export function locale() {
  return (
    ({ en: "en-GB", de: "de-DE", tr: "tr-TR", zh: "zh-CN" } as const)[
      (i18n.resolvedLanguage ?? "en") as Language
    ] ?? "en-GB"
  );
}
export function useLocale() {
  const { i18n: instance } = useTranslation();
  return instance.resolvedLanguage ?? "en";
}
export default i18n;

const canonicalNames = new Map<string, string>([
  ...catalog.map(({ id, name }) => [id, name] as const),
  ["barbell-back-squat", "Barbell back squat"],
  ["barbell-bench-press", "Barbell bench press"],
  ["barbell-deadlift", "Barbell deadlift"],
  ["barbell-overhead-press", "Barbell overhead press"],
]);
export function exerciseLabel(exercise: { id: string; name: string }) {
  return canonicalNames.get(exercise.id) === exercise.name
    ? tr(exercise.name)
    : exercise.name;
}
