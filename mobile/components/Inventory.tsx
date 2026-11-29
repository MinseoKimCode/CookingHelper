import React from 'react';
import { Text, View } from 'react-native';
import { useRecipeBrowser } from '../state/AppProvider';
import { Button } from './ui';
import { ui } from '../theme';
import { ingredientInfo } from '../ingredientInfo';
import { freshness, localToday } from './Fridge';

/**
 * "먼저 쓸 재료": ingredients with an expiry date, soonest first, each with a shortcut
 * to recipes that use it. Quantities and dates are edited on the fridge tiles.
 */
function InventoryContent() {
  const app = useRecipeBrowser();
  const today = localToday();
  const dated = (app.settings.stock || [])
    .filter((item) => item.expires && app.settings.ingredients.includes(item.name))
    .sort((a, b) => a.expires.localeCompare(b.expires));
  const undo = !!app.settings.undoStock?.length;
  if (!dated.length && !undo) return null;
  return (
    <View style={ui.card}>
      {dated.length > 0 && (
        <>
          <View style={{ gap: 2 }}>
            <Text style={ui.heading}>먼저 쓸 재료</Text>
            <Text style={ui.muted}>소비기한이 가까운 순서예요</Text>
          </View>
          {dated.map((item) => {
            const fresh = freshness(item, today);
            return (
              <View
                key={item.name}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}
              >
                <Text style={{ fontSize: 22 }}>{ingredientInfo(item.name).emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={ui.label} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={[ui.muted, { fontSize: 12 }]}>
                    {item.quantity}
                    {item.unit} · {item.expires}
                  </Text>
                </View>
                {fresh && (
                  <Text style={{ fontWeight: '700', color: fresh.tone, minWidth: 44 }}>
                    {fresh.label}
                  </Text>
                )}
                {item.expires >= today && (
                  <Button
                    small
                    secondary
                    disabled={app.searching}
                    onPress={() => void app.recommend(false, item.name)}
                  >
                    먼저 쓰기
                  </Button>
                )}
              </View>
            );
          })}
        </>
      )}
      {undo && (
        <Button small ghost icon="arrow-undo-outline" onPress={app.undoConsumption}>
          마지막에 냉장고에서 뺀 양 되돌리기
        </Button>
      )}
    </View>
  );
}

export const Inventory = React.memo(InventoryContent);
