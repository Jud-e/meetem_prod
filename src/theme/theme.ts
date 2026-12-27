// All semantic light/dark colours live here.
// ThemeProvider already chooses the correct theme from the device appearance.

export type Theme = {
  scheme: 'light' | 'dark';

  // Existing theme contract — preserved for current app components.
  background: string;
  surface: string;
  primary: string;
  onPrimary: string;
  text: string;
  textMuted: string;
  border: string;
  inputBackground: string;
  error: string;

  // Shared semantic tokens for the redesigned interface.
  accent: string;              // Accessible foreground accent on app surfaces.
  soft: string;                // Subtle tinted backgrounds and icon containers.
  pressed: string;             // Pressed/active surface.
  errorBackground: string;     // Destructive action and error surfaces.
  avatarBackground: string;
  disabledBackground: string;
  disabledText: string;
};

export const lightTheme: Theme = {
  scheme: 'light',
  background: '#FAF7F2',
  surface: '#FFFDFA',
  primary: '#104B36',
  onPrimary: '#FFFFFF',
  text: '#171917',
  textMuted: '#686963',
  border: '#E4DFD7',
  inputBackground: '#F3EFE8',
  error: '#A83D38',
  accent: '#104B36',
  soft: '#E5ECE2',
  pressed: '#EEEBE3',
  errorBackground: '#F5E5E0',
  avatarBackground: '#DDE8D6',
  disabledBackground: '#DCE4D9',
  disabledText: '#73806F',
};

export const darkTheme: Theme = {
  scheme: 'dark',
  background: '#161C18',
  surface: '#202A23',
  primary: '#1C654B',
  onPrimary: '#FFFFFF',
  text: '#F3F4EE',
  textMuted: '#B2BAB2',
  border: '#303C34',
  inputBackground: '#252E28',
  error: '#F5A5A0',
  accent: '#B9DDC9',
  soft: '#304339',
  pressed: '#2B382F',
  errorBackground: '#482F2D',
  avatarBackground: '#304339',
  disabledBackground: '#303C34',
  disabledText: '#94A497',
};

// Category illustrations retain distinctive colours in either theme.
// Keeping these pairs together avoids duplicating them in chat and inbox.
export const eventAvatarColors = {
  beach: { bg: '#F6E3C7', fg: '#97601E' },
  technology: { bg: '#DCE8F4', fg: '#345F89' },
  outdoors: { bg: '#DCE9D8', fg: '#386342' },
  games: { bg: '#EAE1F4', fg: '#72549C' },
  market: { bg: '#F3E0D6', fg: '#A15538' },
  music: { bg: '#E7DFF2', fg: '#70508C' },
  sports: { bg: '#DFEBDD', fg: '#397347' },
} as const;
