/** Phone: the menu that slides in from the left, with everything that has no place in the tab bar. */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './icon';
import { Enter } from './motion';
import { C, F, IconName, Signature, Toggle } from './ui';

export type MenuItem = { label: string; note?: string; icon: IconName; on?: boolean; /** keep the menu open, e.g. while checking for updates */ stay?: boolean; /** a switch, and how it stands */ toggle?: boolean; press: () => void };

function Row({ item, close }: { item: MenuItem; close: () => void }) {
  return (
    <Pressable accessibilityRole={item.toggle === undefined ? 'button' : 'switch'} aria-checked={item.toggle} accessibilityLabel={item.label} onPress={() => { if (!item.stay) close(); item.press(); }}
      style={({ pressed, hovered }: any) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 52, paddingHorizontal: 16, borderRadius: 20, backgroundColor: item.on ? 'rgba(255,181,71,0.14)' : pressed || hovered ? 'rgba(247,241,255,0.07)' : 'transparent' })}>
      <Icon name={item.icon} size={22} color={item.on ? C.amber : C.dim} />
      <Text numberOfLines={1} style={{ flex: 1, color: item.on ? C.amber : C.text, fontSize: 16, fontWeight: '700' }}>{item.label}</Text>
      {!!item.note && <Text style={{ color: C.dim, fontSize: 13, fontWeight: '700' }}>{item.note}</Text>}
      {item.toggle !== undefined && <Toggle on={item.toggle} />}
    </Pressable>
  );
}

export function menuSwipe(opening: boolean, finish: () => void) {
  const direction = opening ? 1 : -1;
  return PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      g.numberActiveTouches === 1 && (!opening || g.x0 <= 40) &&
      direction * g.dx > 12 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => {
      if (direction * g.dx >= 55 && Math.abs(g.dx) > 2 * Math.abs(g.dy)) finish();
    },
  }).panHandlers;
}

export function SideMenu({ visible, onClose, name, version, items, foot }: { visible: boolean; onClose: () => void; name: string; version: string; items: MenuItem[]; /** account actions, at the bottom */ foot: MenuItem[] }) {
  const insets = useSafeAreaInsets();
  const [x] = useState(() => new Animated.Value(0)); // 0 = off the left edge, 1 = open
  const swipe = React.useMemo(() => menuSwipe(false, onClose), [onClose]);
  const [shown, setShown] = useState(false);
  if (visible && !shown) setShown(true);
  useEffect(() => {
    if (!shown) return;
    const move = Animated.timing(x, { toValue: visible ? 1 : 0, duration: visible ? 240 : 180, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    move.start(({ finished }) => { if (finished && !visible) setShown(false); });
    return () => move.stop();
  }, [visible, shown, x]);
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,5,14,0.62)', opacity: x }]}>
        <Pressable accessibilityLabel="Close menu" onPress={onClose} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View {...swipe} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '82%', maxWidth: 320, backgroundColor: '#1F1830', borderTopRightRadius: 28, borderBottomRightRadius: 28,
        paddingTop: insets.top + 16, paddingBottom: insets.bottom + 12, paddingHorizontal: 12, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-330, 0] }) }] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingBottom: 18 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#1A0F14', fontSize: 20, fontFamily: F.display }}>{(name[0] || 'M').toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: C.text, fontSize: 17, fontFamily: F.displayB }}>{name}</Text>
            <Text numberOfLines={1} style={{ color: C.dim, fontSize: 12, marginTop: 2 }}>Mujik {version}</Text>
          </View>
        </View>
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
          {items.map((it, i) => <Enter key={it.label} i={i + 1} x={-22} y={0}><Row item={it} close={onClose} /></Enter>)}
        </ScrollView>
        <View style={{ borderTopWidth: 1, borderTopColor: 'rgba(247,241,255,0.08)', paddingTop: 8, gap: 4 }}>
          {foot.map((it) => <Row key={it.icon} item={it} close={onClose} />)}
        </View>
        <Signature style={{ paddingTop: 12, paddingBottom: 4 }} />
      </Animated.View>
    </Modal>
  );
}
