/** Keep every static asset inside the app's repository subdirectory. */
export const appUrl = (path: string) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;

export const repositoryUrl = "https://github.com/Hrshed/barpath";
