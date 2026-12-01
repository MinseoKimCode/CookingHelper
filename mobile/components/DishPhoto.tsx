import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button } from './ui';
import { pickPhoto } from '../services/photos';
import { colors, ui } from '../theme';

/** Dish photos are kept small: they live with every log on the device and in the account. */
export async function pickDishPhoto(camera: boolean) {
  return pickPhoto(camera, 150 * 1024, { maxSide: 720, compress: 0.6 });
}

/** Add, change or remove the photo of a finished dish. */
export function DishPhoto({
  photo,
  onChange,
  onError,
}: {
  photo?: string;
  onChange: (photo: string | undefined) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function choose(camera: boolean) {
    setBusy(true);
    try {
      const next = await pickDishPhoto(camera);
      if (next) onChange(next);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (photo)
    return (
      <View style={{ gap: 8 }}>
        <Image
          source={{ uri: photo }}
          style={s.bigPhoto}
          resizeMode="cover"
          accessibilityLabel="완성한 요리 사진"
        />
        <View style={ui.row}>
          <Button small ghost icon="images-outline" busy={busy} onPress={() => void choose(false)}>
            사진 바꾸기
          </Button>
          <Button small ghost icon="trash-outline" onPress={() => onChange(undefined)}>
            사진 빼기
          </Button>
        </View>
      </View>
    );
  return (
    <View style={s.photoSlot}>
      <Ionicons name="camera-outline" size={26} color={colors.green} />
      <Text style={[ui.muted, { textAlign: 'center' }]}>완성한 요리 사진을 남겨보세요</Text>
      <View style={ui.row}>
        <Button small secondary icon="camera-outline" busy={busy} onPress={() => void choose(true)}>
          사진 찍기
        </Button>
        <Button
          small
          secondary
          icon="images-outline"
          disabled={busy}
          onPress={() => void choose(false)}
        >
          앨범에서 선택
        </Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bigPhoto: {
    width: '100%',
    aspectRatio: 4 / 3,
    maxHeight: 320,
    borderRadius: 16,
    backgroundColor: colors.fill,
  },
  photoSlot: {
    alignItems: 'center',
    gap: 8,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.line,
    backgroundColor: colors.fill,
  },
});
