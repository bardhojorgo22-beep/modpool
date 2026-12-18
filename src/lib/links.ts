// Outbound links shown in the site footer.
export const REPO_URL = 'https://github.com/bardhojorgo22-beep/modpool';
export const README_URL = `${REPO_URL}#readme`;

// >>> VIDEO LINK: set NEXT_PUBLIC_VIDEO_URL at build time (e.g. in Vercel env vars) and redeploy.
// The footer shows a "Watch the video" link only when it is set; nothing renders otherwise.
export const VIDEO_URL = process.env.NEXT_PUBLIC_VIDEO_URL?.trim() || '';
