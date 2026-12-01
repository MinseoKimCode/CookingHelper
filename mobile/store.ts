import { Linking, Platform } from 'react-native';
import { storeSearchUrl } from './recipeTools';

const phone = () =>
  Platform.OS !== 'web' ||
  /Android|iPhone|iPad|iPod|Mobi/i.test(globalThis.navigator?.userAgent ?? '');

/**
 * Opens Coupang's search for an ingredient. On the web it opens a new tab without sending our
 * address along (noreferrer), the way a link typed into the address bar arrives.
 */
export function openStore(name: string) {
  const url = storeSearchUrl(name, phone());
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  void Linking.openURL(url).catch(() => undefined);
}
