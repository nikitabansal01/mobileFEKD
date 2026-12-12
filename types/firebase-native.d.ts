import 'firebase/auth';
import type { Persistence } from 'firebase/auth';

// The installed Firebase React Native entry exports this function; its public
// browser declaration omits it. Metro selects the native implementation.
declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  }): Persistence;
}
