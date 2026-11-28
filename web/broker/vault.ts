// The user's key at rest: AES-GCM ciphertext in IndexedDB, under a key
// derived from a passphrase with PBKDF2-SHA256. Only the broker worker ever
// holds the unlocked bytes.
const DB = "buzz-web-vault";
const STORE = "keys";
const ID = "user";
const ITERATIONS = 600_000;

type Sealed = {
  version: 1;
  pubkey: string;
  salt: Uint8Array;
  iv: Uint8Array;
  ciphertext: ArrayBuffer;
  iterations: number;
};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function derive(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
) {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt.slice(), iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function sealKey(
  secret: Uint8Array,
  pubkey: string,
  passphrase: string,
) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aes = await derive(passphrase, salt, ITERATIONS);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aes,
    secret.slice(),
  );
  const sealed: Sealed = {
    version: 1,
    pubkey,
    salt,
    iv,
    ciphertext,
    iterations: ITERATIONS,
  };
  await run("readwrite", (store) => store.put(sealed, ID));
}

export async function unsealKey(passphrase: string): Promise<Uint8Array> {
  const sealed = await run<Sealed | undefined>("readonly", (store) =>
    store.get(ID),
  );
  if (!sealed) throw new Error("No key is stored in this browser");
  const aes = await derive(passphrase, sealed.salt, sealed.iterations);
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: sealed.iv.slice() },
        aes,
        sealed.ciphertext,
      ),
    );
  } catch {
    throw new Error("Incorrect password. Try again.");
  }
}

/** The stored key's public half, readable without the passphrase. */
export async function storedPubkey(): Promise<string | undefined> {
  return (await run<Sealed | undefined>("readonly", (store) => store.get(ID)))
    ?.pubkey;
}

export async function forgetKey() {
  await run("readwrite", (store) => store.delete(ID));
}
