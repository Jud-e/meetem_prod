import { colors } from "./colors";

export type Theme = {
  scheme: "light" | "dark";
  background: string;
  surface: string;
  primary: string;
  onPrimary: string;
  text: string;
  textMuted: string;
  border: string;
  inputBackground: string;
  error: string;
};

export const lightTheme: Theme = {
  scheme: "light",
  background: colors.white,
  surface: colors.white,
  primary: colors.indigo500,
  onPrimary: colors.white,
  text: colors.neutral500,
  textMuted: colors.neutral300,
  border: colors.neutral50,
  inputBackground: colors.indigo50,
  error: colors.error,
};

export const darkTheme: Theme = {
  scheme: "dark",
  background: colors.teal600,
  surface: colors.teal500,
  primary: colors.teal200,
  onPrimary: colors.white,
  text: colors.white,
  textMuted: colors.neutral100,
  border: colors.teal400,
  inputBackground: colors.teal500,
  error: colors.error,
};
