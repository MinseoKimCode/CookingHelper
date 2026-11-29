import React, { createContext, useContext } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { ui } from '../theme';

export const DesktopLayout = createContext(true);
/**
 * Width of the phone frame when the user forces 모바일 mode on a wide screen, else null.
 * Modals render outside the app's own layout, so they read this to stay inside the frame.
 */
export const PhoneFrame = createContext<number | null>(null);

/** Page width on PC: wider than the phone column, still short enough to read comfortably. */
export const DESKTOP_PAGE = 960;

/**
 * Page scroller. The vertical scrollbar is always hidden (wheel and touch still scroll);
 * on PC horizontal bars stay so mouse users can drag carousels, and the page gets wider.
 */
export function LayoutScrollView(props: React.ComponentPropsWithRef<typeof ScrollView>) {
  const desktop = useContext(DesktopLayout);
  const frame = useContext(PhoneFrame);
  // Only the standard page column grows; screens that chose their own width (sheets) keep it.
  const standard = StyleSheet.flatten(props.contentContainerStyle)?.maxWidth === ui.page.maxWidth;
  const widen = desktop && frame === null && standard && !props.horizontal;
  return (
    <ScrollView
      {...props}
      contentContainerStyle={[props.contentContainerStyle, widen && { maxWidth: DESKTOP_PAGE }]}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={desktop}
    />
  );
}
