import React, {useEffect, useRef, useState} from 'react';
import {Animated, LayoutChangeEvent, PanResponder, StyleSheet, TouchableOpacity, Vibration, View} from 'react-native';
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
  /** Place in the tray grid (shuffled), used while the item isn't in a drop zone. */
  slot: number;
  word: WordType;
  dropZoneIndex: number | null;
  animatedValue: Animated.ValueXY;
}

type Box = { x: number, y: number, width: number, height: number };

const ROW_HEIGHT = 50;
const GAP = 8;
const BORDER = 2;
const TRAY_PADDING = 12;
/** Draggables fill exactly the inside of a drop zone (within its dashed border). */
const ITEM_HEIGHT = ROW_HEIGHT - BORDER * 2;
const TRAY_HEIGHT = TRAY_PADDING * 2 + ROW_HEIGHT * 2 + GAP;

/**
 * Pair mode `[4]`: drag the translations onto the words. Long-press a word to see its definition.
 * The board is re-mounted for every task, so its state starts fresh.
 *
 * All positions are relative to the board itself (never the window), and they are recomputed
 * whenever the board's layout changes — e.g. when the feedback bar shrinks it after checking.
 */
const DragDropBoard = ({words, revealed, onPlacementsChange}: DragDropBoardProps) => {
  const colors = useThemeColors();
  const [boardWidth, setBoardWidth] = useState(0);
  const boardWidthRef = useRef(0);
  const trayYRef = useRef<number | null>(null);
  const dropZonesRef = useRef<Record<number, Box>>({})
  const containerRef = useRef<ViewInstance>(null)
  const zoneRefs = useRef<Record<number, ViewInstance | null>>({})

  const itemWidth = (boardWidth - GAP) / 2 - BORDER * 2;

  // The drag targets are shuffled so the order doesn't give the answer away.
  const [itemsData, setItemsData] = useState<Record<number, ItemDataType>>(() => {
    const order = [...words].sort(() => Math.random() - 0.5);
    return Object.fromEntries(order.map((word, slot) => [word.word.id, {
      word,
      slot,
      dropZoneIndex: null,
      animatedValue: new Animated.ValueXY({x: 0, y: 0}),
    }]));
  })
  const itemsDataRef = useRef(itemsData);
  useEffect(() => {
    itemsDataRef.current = itemsData;
  }, [itemsData]);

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

  /** Where an item rests outside the drop zones: a 2×2 grid in the tray, aligned with the columns above. */
  function homePosition(slot: number) {
    const column = (boardWidthRef.current - GAP) / 2;
    return {
      x: (slot % 2) * (column + GAP) + BORDER,
      y: (trayYRef.current ?? 0) + TRAY_PADDING + Math.floor(slot / 2) * (ROW_HEIGHT + GAP) + BORDER,
    };
  }

  function zonePosition(zone: Box) {
    return {x: zone.x + BORDER, y: zone.y + BORDER};
  }

  function targetOf(item: ItemDataType) {
    const zone = item.dropZoneIndex === null ? undefined : dropZonesRef.current[item.dropZoneIndex];
    return zone ? zonePosition(zone) : homePosition(item.slot);
  }

  /** Puts every item back where it belongs after the layout moved. */
  function snapAll() {
    if (trayYRef.current === null || !boardWidthRef.current) return;
    for (const item of Object.values(itemsDataRef.current)) {
      item.animatedValue.stopAnimation();
      item.animatedValue.setValue(targetOf(item));
    }
  }

  // A row can move inside the rows container without the zone's own frame changing (so the
  // zone's onLayout wouldn't fire); any layout change of the board re-measures all zones.
  function measureZones() {
    const container = containerRef.current;
    if (!container) return;
    words.forEach((_, index) => {
      zoneRefs.current[index]?.measureLayout(
        container,
        (x, y, zoneWidth, zoneHeight) => {
          dropZonesRef.current[index] = {x, y, width: zoneWidth, height: zoneHeight};
          snapAll();
        },
        () => console.error("Failed to measure layout for drop zone", index),
      );
    });
  }

  function onBoardLayout(event: LayoutChangeEvent) {
    boardWidthRef.current = event.nativeEvent.layout.width;
    setBoardWidth(event.nativeEvent.layout.width);
    measureZones();
  }

  function onTrayLayout(event: LayoutChangeEvent) {
    trayYRef.current = event.nativeEvent.layout.y;
    snapAll();
  }

  const handleDrop = (itemId: number, dropX: number, dropY: number) => {
    if (revealed) return;
    const zones = Object.entries(dropZonesRef.current).map(([index, zone]) => ({
      index: parseInt(index),
      ...zone
    }));

    const draggedItem = itemsData[itemId];
    if (!draggedItem) return;

    // The item's centre decides which zone it was dropped on.
    const midX = dropX + itemWidth / 2;
    const midY = dropY + ITEM_HEIGHT / 2;
    const dropZone = zones.find(zone =>
      midX >= zone.x && midX <= zone.x + zone.width && midY >= zone.y && midY <= zone.y + zone.height
    );

    // no drop zone → return to the start position
    if (!dropZone) {
      Animated.spring(draggedItem.animatedValue, {toValue: homePosition(draggedItem.slot), useNativeDriver: false}).start();
      setItemsData(prev => ({...prev, [itemId]: {...prev[itemId], dropZoneIndex: null}}));
      return;
    }

    Vibration.vibrate(30);
    const dropZoneIndex = dropZone.index;

    setItemsData(prev => {
      const prevLocation = prev[itemId];
      const next = {...prev, [itemId]: {...prev[itemId], dropZoneIndex}};

      Animated.spring(draggedItem.animatedValue, {toValue: zonePosition(dropZone), useNativeDriver: false}).start();

      // Someone already in this slot swaps to where the dragged item came from.
      const occupying = Object.values(prev).find(
        (itemData) => itemData.word.word.id !== itemId && itemData.dropZoneIndex === dropZoneIndex
      );
      if (!occupying) return next;

      const otherId = occupying.word.word.id;
      next[otherId] = {...occupying, dropZoneIndex: prevLocation.dropZoneIndex};

      const targetZone = prevLocation.dropZoneIndex === null ? null : dropZonesRef.current[prevLocation.dropZoneIndex];
      Animated.spring(occupying.animatedValue, {
        toValue: targetZone ? zonePosition(targetZone) : homePosition(occupying.slot),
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
          onLayout={onBoardLayout}
          {...pan.panHandlers}>
      <View style={styles.rowsContainer} onLayout={measureZones}>
        {words.map((word, index) => (
          <View key={word.word.id} style={styles.row} onLayout={measureZones}>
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
                  style={[styles.dropZone, {backgroundColor: colors.background_blue_3, borderColor: colors.background_blue_2}]}/>
          </View>
        ))}
      </View>

      <View style={styles.tray} onLayout={onTrayLayout}/>

      {boardWidth > 0 && Object.values(itemsData).map((option) => (
        <DraggableItem
          key={option.word.word.id}
          item={option.word}
          onDrop={handleDrop}
          pan={option.animatedValue}
          width={itemWidth}
          height={ITEM_HEIGHT}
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
  rowsContainer: {flex: 1, paddingVertical: 10, gap: GAP, justifyContent: "center"},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: GAP,
  },
  leftBox: {
    flex: 1,
    height: ROW_HEIGHT,
    borderTopLeftRadius: 15,
    borderBottomLeftRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  dropZone: {
    flex: 1,
    height: ROW_HEIGHT,
    borderTopRightRadius: 15,
    borderBottomRightRadius: 15,
    borderWidth: BORDER,
    borderStyle: "dashed",
  },
  tray: {
    height: TRAY_HEIGHT,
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
