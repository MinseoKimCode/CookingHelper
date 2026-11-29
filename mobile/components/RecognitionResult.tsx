import React, { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Field } from './ui';
import { colors, ui } from '../theme';
import type { Recognition } from '../types';
import { parseIngredients } from '../types';
import { detectionFrame, recognitionCandidates, selectedIngredientNames } from '../recognition';

export function RecognitionResult({
  photo,
  result,
  onConfirm,
  onCancel,
}: {
  photo: string;
  result: Recognition;
  onConfirm: (names: string[]) => void;
  onCancel: () => void;
}) {
  const [candidates, setCandidates] = useState(() => recognitionCandidates(result));
  const [manual, setManual] = useState('');
  const names = selectedIngredientNames(candidates, parseIngredients(manual));
  const invalidName = candidates.some((item) => item.selected && !item.name.trim());
  function toggle(original: string) {
    setCandidates((current) =>
      current.map((item) =>
        item.original === original ? { ...item, selected: !item.selected } : item,
      ),
    );
  }
  return (
    <View style={[ui.card, { gap: 12 }]}>
      <Text style={ui.label}>사진에서 찾은 재료</Text>
      <Text style={ui.muted}>박스나 체크 표시를 눌러 선택하고, 잘못 읽은 이름은 고쳐주세요.</Text>
      <View
        style={{
          width: '100%',
          aspectRatio: result.image.width / result.image.height,
          borderRadius: 10,
          overflow: 'hidden',
          backgroundColor: colors.fill,
        }}
      >
        <Image
          source={{ uri: photo }}
          resizeMode="contain"
          accessibilityLabel="촬영한 사진과 YOLO 재료 탐지 결과"
          style={{ position: 'absolute', width: '100%', height: '100%' }}
        />
        {result.detections.map((detection, index) => {
          const candidate = candidates.find((item) => item.original === detection.name);
          const color = candidate?.selected ? colors.green : colors.muted;
          return (
            <Pressable
              key={index}
              accessibilityRole="checkbox"
              accessibilityLabel={`${candidate?.name || detection.name} 탐지 ${Math.round(detection.confidence * 100)}퍼센트`}
              aria-checked={!!candidate?.selected}
              onPress={() => toggle(detection.name)}
              style={{
                position: 'absolute',
                ...detectionFrame(detection.box),
                borderWidth: 2,
                borderColor: color,
                borderStyle: candidate?.selected ? 'solid' : 'dashed',
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  alignSelf: 'flex-start',
                  fontSize: 11,
                  color: 'white',
                  backgroundColor: color,
                  paddingHorizontal: 4,
                  paddingVertical: 2,
                }}
              >
                {candidate?.name || detection.name} {Math.round(detection.confidence * 100)}%
              </Text>
            </Pressable>
          );
        })}
      </View>
      {result.provider === 'openai' && (
        <Text style={ui.muted}>
          기본 인식으로 찾지 못해 AI로 다시 확인했어요. 이름이 맞는지 꼭 확인해주세요.
        </Text>
      )}
      {!!result.message && <Text style={ui.muted}>{result.message}</Text>}
      {!candidates.length && !result.message && (
        <Text style={ui.muted}>
          인식한 재료가 없어요. 재료가 잘 보이게 다시 찍거나 아래에 직접 적어주세요.
        </Text>
      )}
      {candidates.map((item) => (
        <View key={item.original} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={`${item.name || item.original} 선택`}
            aria-checked={item.selected}
            onPress={() => toggle(item.original)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons
              name={item.selected ? 'checkbox' : 'square-outline'}
              size={26}
              color={item.selected ? colors.green : colors.muted}
            />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Field
              label={
                item.confidence === null
                  ? `${item.original} · AI 인식`
                  : `${item.original} · 신뢰도 ${Math.round(item.confidence * 100)}%`
              }
              accessibilityLabel={`${item.original} 인식 이름 수정`}
              value={item.name}
              maxLength={40}
              onChangeText={(name) =>
                setCandidates((current) =>
                  current.map((candidate) =>
                    candidate.original === item.original ? { ...candidate, name } : candidate,
                  ),
                )
              }
            />
          </View>
        </View>
      ))}
      <Field
        label="빠진 재료 직접 추가"
        value={manual}
        onChangeText={setManual}
        placeholder="쉼표로 나눠 입력해주세요"
        multiline
      />
      <Text style={ui.muted}>
        기본 인식: 사과·바나나·당근·브로콜리·오렌지. 하나도 찾지 못하면 AI로 한 번 더 확인해요.
      </Text>
      <View style={ui.row}>
        <Button small disabled={!names.length || invalidName} onPress={() => onConfirm(names)}>
          {`선택한 재료 ${names.length}개 추가`}
        </Button>
        <Button small ghost onPress={onCancel}>
          취소
        </Button>
      </View>
    </View>
  );
}
