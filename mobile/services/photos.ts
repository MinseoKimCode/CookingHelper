import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Alert, Linking, Platform } from 'react-native';

/**
 * Picks or takes a photo and returns it as a JPEG data URL whose longer side is at most `maxSide`.
 * Smaller photos upload faster; recognition and cooking-log photos need far less than 1440.
 */
export async function pickPhoto(
  camera = false,
  maxBytes = 5 * 1024 * 1024,
  { maxSide = 1440, compress = 0.78 } = {},
) {
  if (Platform.OS !== 'web') {
    const permission = camera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      const what = camera ? '카메라' : '사진';
      // Once refused, iOS and Android stop showing the prompt; only the settings app can undo it.
      if (!permission.canAskAgain)
        Alert.alert(`${what} 권한이 꺼져 있어요`, `설정에서 한끼의 ${what} 접근을 허용해주세요.`, [
          { text: '닫기', style: 'cancel' },
          { text: '설정 열기', onPress: () => void Linking.openSettings() },
        ]);
      throw new Error(`${what} 접근 권한을 설정에서 허용해주세요.`);
    }
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.85,
    allowsMultipleSelection: false,
  };
  let result: ImagePicker.ImagePickerResult;
  try {
    result = camera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  } catch (cause) {
    // e.g. no camera app (emulator, iOS simulator) or the picker failed to open.
    throw new Error(
      camera
        ? '카메라를 열 수 없어요. 앨범에서 사진을 선택해주세요.'
        : '사진 보관함을 열 수 없어요. 잠시 후 다시 시도해주세요.',
      { cause },
    );
  }
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > maxSide)
    context.resize(asset.width >= asset.height ? { width: maxSide } : { height: maxSide });
  const rendered = await context.renderAsync();
  // A detailed photo can come out over the limit; lower the JPEG quality before giving up.
  for (let quality = compress; ; quality -= 0.15) {
    const image = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: quality,
      base64: true,
    });
    if (image.base64 && (image.base64.length * 3) / 4 <= maxBytes)
      return `data:image/jpeg;base64,${image.base64}`;
    if (quality - 0.15 < 0.3) throw new Error('사진 용량이 커요. 더 작은 사진을 선택해주세요.');
  }
}
