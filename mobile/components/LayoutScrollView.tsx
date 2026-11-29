import React, { createContext, useContext } from 'react';
import { ScrollView } from 'react-native';

export const DesktopLayout = createContext(true);
/**
 * Width of the phone frame when the user forces 모바일 mode on a wide screen, else null.
 * Modals render outside the app's own layout, so they read this to stay inside the frame.
 */
export const PhoneFrame = createContext<number | null>(null);

export function LayoutScrollView(props: React.ComponentPropsWithRef<typeof ScrollView>) {
  const desktop = useContext(DesktopLayout);
  return (
    <ScrollView
      {...props}
      showsVerticalScrollIndicator={desktop}
      showsHorizontalScrollIndicator={desktop}
    />
  );
}
