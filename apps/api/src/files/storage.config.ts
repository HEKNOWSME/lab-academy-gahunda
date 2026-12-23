import { createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { InMemoryDisk, LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';
import { filesMode, type Env } from '../config/env.js';

/** One private disk: a folder on your computer, a bucket in production. Nothing on it has a public address. */
export function createStorageOptions(config: ConfigService<Env, true>): StorageModuleOptions {
  const get = <K extends keyof Env>(key: K) => config.get(key, { infer: true });
  switch (filesMode(config)) {
    case 's3':
      return {
        disks: {
          private: new S3Disk({
            bucket: get('S3_BUCKET')!,
            endpoint: get('S3_ENDPOINT'),
            region: get('S3_REGION'),
            credentials: { accessKeyId: get('S3_ACCESS_KEY_ID')!, secretAccessKey: get('S3_SECRET_ACCESS_KEY')! },
            timeout: '10s',
          }),
        },
      };
    case 'local':
      return { disks: { private: new LocalDisk({ root: get('FILES_DIR'), signedUrls: { baseUrl: `http://localhost:${get('PORT')}/files`, keys: [createHmac('sha256', get('APP_SECRET')).update('files').digest('hex')] } }) } };
    case 'off':
      // Never used: the routes answer 404. A folder on a server would be gone after the next deploy.
      return { disks: { private: new InMemoryDisk() } };
  }
}
