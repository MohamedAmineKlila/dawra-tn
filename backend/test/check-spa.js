// Quick end-to-end check that the backend serves the built SPA + assets.
const base = 'http://127.0.0.1:4000';

async function main() {
  const res = await fetch(`${base}/`);
  const html = await res.text();
  console.log('HTML:', res.status, 'bytes=', html.length, 'has #app =', html.includes('id="app"'));

  const asset = (html.match(/assets\/index-[^"']+\.js/) || [])[0];
  if (asset) {
    const a = await fetch(`${base}/${asset}`);
    console.log('JS asset:', a.status, asset);
  } else {
    console.log('JS asset: NOT FOUND in HTML');
  }

  const css = (html.match(/assets\/index-[^"']+\.css/) || [])[0];
  if (css) {
    const c = await fetch(`${base}/${css}`);
    console.log('CSS asset:', c.status, css);
  }

  // SPA fallback for deep routes
  const deep = await fetch(`${base}/optimizer`);
  console.log('SPA fallback /optimizer:', deep.status, (await deep.text()).includes('id="app"'));

  const api = await (await fetch(`${base}/api/config`)).json();
  console.log('config maps mode =', api.maps?.mode, '| ai =', JSON.stringify(api.ai || null));
}

main().catch((e) => {
  console.error('CHECK FAILED:', e.message);
  process.exit(1);
});
