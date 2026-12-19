// L'écran d'installation n'est utile que dans un navigateur, pas depuis l'icône de l'application.
export const MODES_APPLICATION = ["standalone", "minimal-ui", "window-controls-overlay"] as const;
export type MediaInstallation = (requete: string) => { matches: boolean };

export function estModeApplication(matchMedia: MediaInstallation | undefined, appleStandalone?: boolean) {
  return appleStandalone === true || MODES_APPLICATION.some((mode) => matchMedia?.(`(display-mode: ${mode})`).matches === true);
}
