import React, {useEffect, useRef, useState} from 'react';
import {Animated, PanResponder, StyleSheet, TouchableOpacity, useWindowDimensions, Vibration, View} from 'react-native';
import DraggableItem from './DraggableItem';
import {ThemedText} from "@/components/theme/ThemedText";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import {WordType} from "@/context/GlobalLearningContext";
import {ThemedView} from "@/components/theme/ThemedView";

/** Instance type of a mounted <View> (View itself is a component type in RN 0.8x typings). */
type ViewInstance = React.ComponentRef<typeof View>;

type DragDropBoardProps = {
  /** Words on the left; each `language` decides which side is shown and which is dragged. */
  words: WordType[]
  /** Show ✓ / ✗ on the placed answers (after the user checked). */
  revealed: boolean
  /** Called on every change: left word id → id of the word whose translation was dropped on it. */
  onPlacementsChange: (placements: Record<number, number>) => void
}

type ItemDataType = {
  initialPosition: { x: number, y: number };
  word: WordType;
  dropZoneIndex: number | null;
  animatedValue: Animated.ValueXY;
}

function initialPosition(index: number, width: number, height: number) {
  return {
    x: 10 + (index % 2 * (width / 2 - 7)),
    y: height - 300 + (index > 1 ? 60 : 0)
  }
}

/**
 * Pair mode `[4]`: drag the translations onto the words. Long-press a word to see its definition.
 * The board is re-mounted for every task, so its state starts fresh.
 */
const DragDropBoard = ({words, revealed, onPlacementsChange}: DragDropBoardProps) => {
  const colors = useThemeColors();
  const {width, height} = useWindowDimensions()
  const dropZonesRef = useRef<Record<number, { x: number, y: number, width: number, height: number }>>({})
  const containerRef = useRef<ViewInstance>(null)
  const zoneRefs = useRef<Record<number, ViewInstance | null>>({})

  // The drag targets are shuffled so the order doesn't give the answer away.
  const [itemsData, setItemsData] = useState<Record<number, ItemDataType>>(() => {
    const order = [...words].sort(() => Math.random() - 0.5);
    return Object.fromEntries(order.map((word, index) => [word.word.id, {
      word,
      dropZoneIndex: null,
      initialPosition: initialPosition(index, width, height),
      animatedValue: new Animated.ValueXY(initialPosition(index, width, height)),
    }]));
  })

  const [previewWord, setPreviewWord] = useState<WordType | null>(null);
  const previewWordRef = useRef<WordType | null>(null);

  // The ref is only read inside the gesture callbacks (at gesture time), never during render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => previewWordRef.current !== null,
      onMoveShouldSetPanResponderCapture: () => previewWordRef.current !== null,
      onStartShouldSetPanResponder: () => previewWordRef.current !== null,
      onMoveShouldSetPanResponder: () => previewWordRef.current !== null,
      onPanResponderRelease: () => {
        setPreviewWord(null);
        previewWordRef.current = null;
      },
      onPanResponderTerminate: () => {
        setPreviewWord(null);
        previewWordRef.current = null;
      },
    })
  );

  useEffect(() => {
    const placements: Record<number, number> = {};
    for (const item of Object.values(itemsData)) {
      if (item.dropZoneIndex != null) placements[words[item.dropZoneIndex].word.id] = item.word.word.id;
    }
    onPlacementsChange(placements);
  }, [itemsData, words, onPlacementsChange]);

  const handleDropZoneLayout = (index: number) => {
    const container = containerRef.current;
    if (!container) return;
    zoneRefs.current[index]?.measureLayout(
      container,
      (x, y, zoneWidth, zoneHeight) => {
        dropZonesRef.current[index] = {x, y, width: zoneWidth, height: zoneHeight};
      },
      () => {
        console.error("Failed to measure layout for drop zone", index);
      }
    );
  };

  const handleDrop = (itemId: number, dropX: number, dropY: number) => {
    if (revealed) return;
    const zones = Object.entries(dropZonesRef.current).map(([index, zone]) => ({
      index: parseInt(index),
      ...zone
    }));

    const draggedItem = itemsData[itemId];
    if (!draggedItem) return;

    const dropZone = zones.find(zone => {
      const midX = dropX + zone.width / 2;
      const midY = dropY + zone.height / 2;
      return midX >= zone.x && midX <= zone.x + zone.width && midY >= zone.y && midY <= zone.y + zone.height;
    });

    // no drop zone → return to the start position
    if (!dropZone) {
      Animated.spring(draggedItem.animatedValue, {toValue: draggedItem.initialPosition, useNativeDriver: false}).start();
      setItemsData(prev => ({...prev, [itemId]: {...prev[itemId], dropZoneIndex: null}}));
      return;
    }

    Vibration.vibrate(30);
    const dropZoneIndex = dropZone.index;

    setItemsData(prev => {
      const prevLocation = prev[itemId];
      const next = {...prev, [itemId]: {...prev[itemId], dropZoneIndex}};

      Animated.spring(draggedItem.animatedValue, {toValue: {x: dropZone.x, y: dropZone.y}, useNativeDriver: false}).start();

      // Someone already in this slot swaps to where the dragged item came from.
      const occupying = Object.values(prev).find(
        (itemData) => itemData.word.word.id !== itemId && itemData.dropZoneIndex === dropZoneIndex
      );
      if (!occupying) return next;

      const otherId = occupying.word.word.id;
      next[otherId] = {...occupying, dropZoneIndex: prevLocation.dropZoneIndex};

      const targetZone = prevLocation.dropZoneIndex === null ? null : dropZonesRef.current[prevLocation.dropZoneIndex];
      Animated.spring(occupying.animatedValue, {
        toValue: targetZone ? {x: targetZone.x, y: targetZone.y} : occupying.initialPosition,
        useNativeDriver: false,
      }).start();

      return next;
    });
  };

  function onWordLongPress(word: WordType) {
    Vibration.vibrate(50);
    setPreviewWord(word);
    previewWordRef.current = word;
  }

  return (
    <View ref={containerRef}
          style={styles.container}
          {...pan.panHandlers}>
      <View style={styles.rowsContainer}>
        {words.map((word, index) => (
          <View key={word.word.id} style={styles.row}>
            <TouchableOpacity
              style={[styles.leftBox, {backgroundColor: colors.background_blue_2}]}
              onLongPress={() => onWordLongPress(word)}
              activeOpacity={0.8}
            >
              <ThemedText style={{textAlign: "center"}} numberOfLines={2}>
                {word.language === "en" ? word.word.word_en : word.word.word_pl}
              </ThemedText>
            </TouchableOpacity>
            <View ref={(ref) => {
              zoneRefs.current[index] = ref;
            }}
                  style={[styles.dropZone, {backgroundColor: colors.background_blue_3, borderColor: colors.background_blue_2}]}
                  onLayout={() => handleDropZoneLayout(index)}>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.bottomArea}/>

      {Object.values(itemsData).map((option) => (
        <DraggableItem
          key={option.word.word.id}
          item={option.word}
          onDrop={handleDrop}
          pan={option.animatedValue}
          revealAnswer={revealed}
          valid={option.dropZoneIndex != null && option.word.word.id === words[option.dropZoneIndex].word.id}
        />
      ))}
      {previewWord && (
        <ThemedView style={[styles.previewBox, {borderColor: colors.accent_blue}]} colorKey={"background_blue_2"}>
          <ThemedText type={"title"}>
            {previewWord.language === 'en' ? previewWord.word.word_en : previewWord.word.word_pl}
          </ThemedText>
          <ThemedText type={"subtitle"} colorKey={"text_secondary"}>
            Definition:
          </ThemedText>
          <ThemedText type={"small"} colorKey={"text_secondary"}>
            {previewWord.word.definition_en}
          </ThemedText>
          {previewWord.word.examples.length > 0 && (
            <>
              <ThemedText type={"subtitle"} colorKey={"text_secondary"}>
                {previewWord.word.examples.length > 1 ? "Examples:" : "Example:"}
              </ThemedText>
              {previewWord.word.examples.map(example => (
                <ThemedText key={example} type={"small"} colorKey={"text_secondary"}>
                  - {example}
                </ThemedText>
              ))}
            </>
          )}
        </ThemedView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
  rowsContainer: {flex: 2, paddingVertical: 10, gap: 8, justifyContent: "center"},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  leftBox: {
    flex: 1,
    height: 50,
    borderTopLeftRadius: 15,
    borderBottomLeftRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  dropZone: {
    flex: 1,
    height: 50,
    borderTopRightRadius: 15,
    borderBottomRightRadius: 15,
    borderWidth: 2,
    borderStyle: "dashed",
  },
  bottomArea: {
    flex: 1,
  },
  previewBox: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    padding: 15,
    borderRadius: 15,
    justifyContent: 'center',
    zIndex: 1000,
    gap: 10,
    shadowColor: '#000',
    borderWidth: 1
  }
});

export default DragDropBoard;
