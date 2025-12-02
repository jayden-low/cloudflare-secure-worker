export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // --- ROUTER: Step 1 ---
    // This is a simple router. It checks the path to decide what to do.
    if (url.pathname === '/secure') {
      return handleIdentityRequest(request, env);
    }

    const match = url.pathname.match(/^\/secure\/([A-Z]{2})$/);
    if (match) {
      // The country code is the first captured group, e.g., "MY"
      const countryCode = match[1];
      return handleFlagRequest(request, env, countryCode);
    }

    return new Response('Not Found', { status: 404 });
  },
};

/**
 * Handles the '/secure' path.
 * Returns HTML with identity info.
 */
async function handleIdentityRequest(request, env) {
  // Fetch identity from Cloudflare Access
  const identityURL = new URL(request.url);
  identityURL.pathname = '/cdn-cgi/access/get-identity';
  const identityResponse = await fetch(identityURL, { headers: request.headers });
  const identity = await identityResponse.json();

  const email = identity.email ?? 'N/A';
  const countryCode = identity?.geo?.country ?? 'N/A';
  const timestamp = new Date().toISOString(); // Get the current timestamp

  // Use Intl.DisplayNames for a robust country name lookup
  let countryName = 'Unknown';
  if (countryCode && countryCode !== 'N/A') {
      try {
          const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
          countryName = regionNames.of(countryCode);
      } catch (e) {
          countryName = countryCode;
      }
  }

  // --- REQUIREMENT FULFILLED: Changed HTML output ---
  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Identity</title>
      <link rel="stylesheet" href="https://unpkg.com/sakura.css/css/sakura-vader.css" type="text/css">
    </head>
    <body>
      <p>
        <strong>${email}</strong> authenticated at <strong>${timestamp}</strong> from 
        <a href="/secure/${countryCode}">${countryName}</a>.
      </p>
    </body>
    </html>
  `;

  return new Response(html, {
    headers: { 'Content-Type': 'text/html;charset=UTF-8' },
  });
}

/**
 * Handles the '/secure/${COUNTRY}' path.
 * Fetches a flag from the R2 bucket and returns it.
 */
async function handleFlagRequest(request, env, countryCode) {
  // The key in R2 should match the file name, e.g., "MY.svg"
  const r2Key = `${countryCode}.svg`;

  // --- REQUIREMENT FULFILLED: Fetch from R2 ---
  const flagObject = await env.FLAGS_BUCKET.get(r2Key);

  if (flagObject === null) {
    return new Response(`Flag for ${countryCode} not found`, { status: 404 });
  }

  // --- REQUIREMENT FULFILLED: Set appropriate content type ---
  const headers = new Headers();
  flagObject.writeHttpMetadata(headers); // Copies metadata like Content-Type from R2
  headers.set('etag', flagObject.httpEtag); // Important for caching
// --- ADD THIS LINE ---
  // This ensures the browser knows it's an SVG image, regardless of R2 metadata.
  headers.set('Content-Type', 'image/svg+xml');

  return new Response(flagObject.body, {
    headers,
  });
}
