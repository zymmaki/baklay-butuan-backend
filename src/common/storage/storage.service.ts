/** The three folders images are stored under, in both drivers. */
export type StorageFolder = 'profiles' | 'establishments' | 'reviews';

/**
 * Where image files live (SKILL.md section 9). Inject this class; StorageModule
 * provides LocalStorageService or SupabaseStorageService based on STORAGE_DRIVER.
 *
 * - save(): verifies the magic bytes, stores the file under a random name, and
 *   returns the value to put in the VARCHAR(500) column.
 * - remove(): best-effort delete of a stored value; never throws, and ignores
 *   null, values from the other driver, and files that are already gone.
 *   Delete the database row first, then call remove().
 */
export abstract class StorageService {
  abstract save(
    file: Express.Multer.File,
    folder: StorageFolder,
  ): Promise<string>;

  abstract remove(storedValue: string | null | undefined): Promise<void>;
}
