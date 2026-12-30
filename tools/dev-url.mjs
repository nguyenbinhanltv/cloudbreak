/** Address of the server the tools look at. It is never guessed: on the usual port the game of somebody else may be running. */
export function devUrl() {
  const url = process.env.DEV_URL;
  if (url) return url.replace(/\/$/, '');
  console.error('Set DEV_URL to the server to look at (npm run dev prints its address), for example\n  export DEV_URL=http://127.0.0.1:5317');
  process.exit(1);
}
