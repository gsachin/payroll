import { createHash, createHmac } from "node:crypto";

export type SignedUrl = {
  readonly url: string;
  readonly expiresAt: Date;
};

export type DownloadedObject = {
  readonly body: Buffer;
  readonly contentType: string | null;
};

export interface FileStorage {
  createUploadUrl(
    storageKey: string,
    contentType: string,
    expiresInSeconds: number,
    now?: Date,
  ): SignedUrl;
  createDownloadUrl(
    storageKey: string,
    expiresInSeconds: number,
    now?: Date,
  ): SignedUrl;
  putObject(
    storageKey: string,
    body: Buffer,
    contentType: string,
  ): Promise<void>;
  getObject(storageKey: string): Promise<DownloadedObject | null>;
}

type StorageConfig = {
  readonly endpoint: string;
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
};

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function readStorageConfig(): StorageConfig {
  const endpoint = process.env.FILE_STORAGE_ENDPOINT?.trim();
  const bucket = process.env.FILE_STORAGE_BUCKET?.trim();
  const accessKeyId = process.env.FILE_STORAGE_ACCESS_KEY_ID?.trim();
  const secretAccessKey =
    process.env.FILE_STORAGE_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Private file storage is not configured (FILE_STORAGE_* environment variables are required).",
    );
  }
  return {
    endpoint,
    bucket,
    region: process.env.FILE_STORAGE_REGION?.trim() || "ap-south-1",
    accessKeyId,
    secretAccessKey,
  };
}

export class S3CompatibleFileStorage implements FileStorage {
  private readonly config: StorageConfig;

  constructor(config: StorageConfig) {
    this.config = config;
  }

  private buildPath(storageKey: string): {
    canonicalUri: string;
    origin: string;
    host: string;
  } {
    const endpointUrl = new URL(this.config.endpoint);
    const basePath = endpointUrl.pathname.replace(/\/+$/, "");
    const keyPath = storageKey
      .split("/")
      .filter((segment) => segment.length > 0)
      .map(encodeRfc3986)
      .join("/");
    const canonicalUri = `${basePath}/${encodeRfc3986(this.config.bucket)}/${keyPath}`;
    return {
      canonicalUri,
      origin: `${endpointUrl.protocol}//${endpointUrl.host}`,
      host: endpointUrl.host,
    };
  }

  private presign(
    method: "GET" | "PUT",
    storageKey: string,
    expiresInSeconds: number,
    now: Date,
  ): SignedUrl {
    const { canonicalUri, origin, host } = this.buildPath(storageKey);
    const { amzDate, dateStamp } = formatAmzDate(now);
    const scope = `${dateStamp}/${this.config.region}/s3/aws4_request`;
    const parameterEntries: Array<[string, string]> = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      [
        "X-Amz-Credential",
        `${this.config.accessKeyId}/${scope}`,
      ],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(expiresInSeconds)],
      ["X-Amz-SignedHeaders", "host"],
    ];
    const canonicalQuery = parameterEntries
      .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
      .sort()
      .join("&");
    const canonicalHeaders = `host:${host}\n`;
    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      "host",
      "UNSIGNED-PAYLOAD",
    ].join("\n");
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join("\n");
    const signingKey = hmac(
      hmac(
        hmac(
          hmac(`AWS4${this.config.secretAccessKey}`, dateStamp),
          this.config.region,
        ),
        "s3",
      ),
      "aws4_request",
    );
    const signature = hmac(signingKey, stringToSign).toString("hex");
    return {
      url: `${origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`,
      expiresAt: new Date(now.getTime() + expiresInSeconds * 1000),
    };
  }

  createUploadUrl(
    storageKey: string,
    _contentType: string,
    expiresInSeconds: number,
    now: Date = new Date(),
  ): SignedUrl {
    return this.presign("PUT", storageKey, expiresInSeconds, now);
  }

  createDownloadUrl(
    storageKey: string,
    expiresInSeconds: number,
    now: Date = new Date(),
  ): SignedUrl {
    return this.presign("GET", storageKey, expiresInSeconds, now);
  }

  async putObject(
    storageKey: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    const signed = this.createUploadUrl(storageKey, contentType, 300);
    const response = await fetch(signed.url, {
      method: "PUT",
      headers: { "content-type": contentType },
      body: new Uint8Array(body),
    });
    if (!response.ok) {
      throw new Error(`Private storage upload failed with status ${response.status}.`);
    }
  }

  async getObject(storageKey: string): Promise<DownloadedObject | null> {
    const signed = this.createDownloadUrl(storageKey, 300);
    const response = await fetch(signed.url, { method: "GET" });
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`Private storage read failed with status ${response.status}.`);
    }
    return {
      body: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get("content-type"),
    };
  }
}

export function getFileStorage(): FileStorage {
  return new S3CompatibleFileStorage(readStorageConfig());
}
