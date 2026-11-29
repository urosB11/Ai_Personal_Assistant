import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ZodType, ZodTypeDef } from "zod";

export type JsonFileStoreOptions<T> = {
  fileName: string;
  /** Zod schema used to validate on load and after every mutation. */
  schema: ZodType<T, ZodTypeDef, unknown>;
  /** Used when the file does not exist or cannot be parsed. */
  fallback: () => T;
  /** Called once after loading so callers can enforce size caps. */
  normalize?: (data: T) => T;
};

/**
 * Small JSON-file-backed store with atomic writes (temp file + rename) and
 * defensive loading: a corrupt file is backed up and replaced by the fallback
 * instead of crashing the service.
 *
 * Single-process usage: mutations share one in-memory document, so concurrent
 * updates cannot interleave read-modify-write cycles.
 */
export class JsonFileStore<T> {
  private constructor(
    private readonly filePath: string,
    private readonly schema: ZodType<T, ZodTypeDef, unknown>,
    private data: T
  ) {}

  static async open<T>(dir: string, options: JsonFileStoreOptions<T>): Promise<JsonFileStore<T>> {
    await mkdir(dir, { recursive: true });
    const filePath = path.join(dir, options.fileName);

    let data: T;
    try {
      const raw = await readFile(filePath, "utf8");
      data = options.schema.parse(JSON.parse(raw));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === "ENOENT") {
        data = options.fallback();
      } else {
        const backup = `${filePath}.corrupt-${Date.now()}`;
        await copyFile(filePath, backup).catch(() => undefined);
        console.warn(
          `[data] ${options.fileName} inválido o corrupto; respaldado en ${path.basename(backup)} y reiniciado. ` +
            `(${error instanceof Error ? error.message : String(error)})`
        );
        data = options.fallback();
      }
    }

    if (options.normalize) data = options.normalize(data);
    return new JsonFileStore(filePath, options.schema, data);
  }

  get(): T {
    return this.data;
  }

  /** Applies the mutation, re-validates the document and persists it atomically. */
  async update(mutate: (data: T) => void): Promise<void> {
    mutate(this.data);
    this.data = this.schema.parse(this.data);
    const tempPath = `${this.filePath}.tmp`;
    await writeFile(tempPath, JSON.stringify(this.data, null, 2), "utf8");
    await rename(tempPath, this.filePath);
  }
}
