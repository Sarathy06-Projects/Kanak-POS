import crypto from 'node:crypto';
import { AwsClient } from 'aws4fetch';

function getStorageConfig() {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || 'us-east-2';
  const bucket = process.env.S3_BUCKET || 'invoice';

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    return null;
  }

  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: 's3',
    region,
  });

  return {
    client,
    endpoint: endpoint.replace(/\/+$/, ''),
    bucket,
  };
}

export function isObjectStorageConfigured(): boolean {
  return getStorageConfig() !== null;
}

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export async function uploadTenantLogo(
  tenantId: string,
  contentType: string,
  bytes: Uint8Array
): Promise<{ key: string; publicPath: string }> {
  const cfg = getStorageConfig();
  if (!cfg) {
    throw new Error('Object storage is not configured');
  }

  const ext = ALLOWED_IMAGE_TYPES[contentType];
  if (!ext) {
    throw new Error('Only PNG, JPEG, or WebP logo images are supported');
  }

  if (bytes.byteLength === 0 || bytes.byteLength > 1024 * 1024) {
    throw new Error('Logo file must be between 1 byte and 1 MB');
  }

  const fileId = crypto.randomUUID();
  const key = `logos/${tenantId}/${fileId}.${ext}`;
  const targetUrl = `${cfg.endpoint}/${cfg.bucket}/${key}`;

  const res = await cfg.client.fetch(targetUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(bytes.byteLength),
    },
    body: Buffer.from(bytes),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Storage upload failed (${res.status}): ${errText}`);
  }

  return {
    key,
    publicPath: `/api/assets/logo/${tenantId}/${fileId}.${ext}`,
  };
}

export async function fetchTenantLogo(
  tenantId: string,
  filename: string
): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  if (!/^[a-f0-9-]+\.(png|jpg|webp)$/i.test(filename)) {
    return null;
  }
  const cfg = getStorageConfig();
  if (!cfg) {
    return null;
  }
  const key = `logos/${tenantId}/${filename}`;
  const targetUrl = `${cfg.endpoint}/${cfg.bucket}/${key}`;
  const res = await cfg.client.fetch(targetUrl, { method: 'GET' });
  if (!res.ok) {
    return null;
  }
  return {
    body: await res.arrayBuffer(),
    contentType: res.headers.get('content-type') || 'image/png',
  };
}
