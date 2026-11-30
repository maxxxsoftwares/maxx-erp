import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';

/**
 * Serves the company logo from public/logo.png.
 * If the file does not exist locally, downloads it from LOGO_DOWNLOAD_URL
 * and saves it so subsequent requests use the local copy.
 *
 * Set LOGO_DOWNLOAD_URL in your environment to the remote server URL that
 * hosts the logo (e.g. http://129.225.86.148/logo.png).
 */

const PUBLIC_DIR = path.join(process.cwd(), 'public');
const LOGO_PATH = path.join(PUBLIC_DIR, 'logo.png');
const DOWNLOAD_URL = process.env.LOGO_DOWNLOAD_URL || process.env.LOGO_URL || '';

async function ensurePublicDir() {
  try {
    await fs.access(PUBLIC_DIR);
  } catch {
    await fs.mkdir(PUBLIC_DIR, { recursive: true });
  }
}

async function downloadLogoBuffer() {
  if (!DOWNLOAD_URL) return null;
  try {
    const res = await fetch(DOWNLOAD_URL, { redirect: 'follow' });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    console.error('Logo download failed:', e.message);
    return null;
  }
}

export async function GET() {
  try {
    // Try to read the local logo first
    let buffer;
    try {
      buffer = await fs.readFile(LOGO_PATH);
    } catch {
      // Not present locally — try downloading from remote server
      buffer = await downloadLogoBuffer();
      if (!buffer) {
        return NextResponse.json({ error: 'Logo not found' }, { status: 404 });
      }
      // Save locally for next time (works on OCI VM; skipped on read-only FS like Vercel)
      try {
        await ensurePublicDir();
        await fs.writeFile(LOGO_PATH, buffer);
      } catch {}
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400, immutable',
      },
    });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}
