// Same palette as the Flutter prototype's AppColors — teal ramp for dark
// mode, indigo ramp for light mode, neutral ramp for text/surfaces.
export const colors = {
  teal50: "#B0DFF6",
  teal100: "#5DBCE0",
  teal200: "#4894B1", // primary dark-mode accent
  teal300: "#346E84",
  teal400: "#214A5A",
  teal500: "#0F2932",
  teal600: "#051319",

  indigo50: "#EFF0FE",
  indigo100: "#CCD0FD",
  indigo200: "#9CA5FC",
  indigo300: "#697AFA",
  indigo400: "#1E4DF7",
  indigo500: "#0E31AA", // primary light-mode accent
  indigo600: "#041862",

  neutral50: "#D6D8DA",
  neutral100: "#ADB1B3",
  neutral200: "#888B8D",
  neutral300: "#656768",
  neutral400: "#434546",
  neutral500: "#242526",
  neutral600: "#101111",

  white: "#FFFFFF",
  error: "#DC2626",
} as const;
