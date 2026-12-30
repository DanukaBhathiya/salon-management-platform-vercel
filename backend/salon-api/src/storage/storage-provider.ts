/**
 * The object storage boundary. Browsers upload to private storage. Only the
 * server writes to public storage, after checking the content.
 */
export abstract class StorageProvider {
  /** Lets a browser send one file with PUT. The address works for up to two hours. */
  abstract createUploadUrl(key: string): Promise<string>;
  /** Null when nothing was uploaded. */
  abstract readUpload(key: string): Promise<Buffer | null>;
  abstract publish(key: string, content: Buffer, contentType: string): Promise<void>;
  /** Missing objects are ignored. */
  abstract remove(area: 'uploads' | 'public', keys: string[]): Promise<void>;
  abstract publicUrl(key: string): string;
}
